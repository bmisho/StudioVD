import type { BlockDef, NodeId, SceneDocument, SchematicEdge } from "@/core/schema"
import type { Firmware } from "@/core/schema/firmware"
import { pushPull } from "../../chip/pinLaws"
import { AvrBoard, PIN_COUNT, type PinMode } from "../../firmware/avrBoard"
import { analogChannel, pinNumber } from "../../firmware/boardPins"
import { textToFlash } from "../../firmware/flash"
import { stepSignals, stepsText } from "../../firmware/steps"
import { conductance, twoTerminal } from "../stampKit"
import { asNumber, type Behaviour, type Instance, type Reader } from "../types"

// A board running its compiled program (PLAN 25.2). The chip steps along with the circuit: it
// runs over each step with the voltages just solved, and the next solve sees what its pins do.
// The chip itself lives in the run (`machines`); `state` holds only what its pins show.

/** ATmega328P: output resistance about 25 Ω (as "Logic output"), pull-up 20 to 50 kΩ. */
const R_OUT = 25
const R_PULL = 35e3
/** ATmega328P datasheet, electrical characteristics: VIL 0.3·VCC, VIH 0.6·VCC; 40 mA a pin. */
const VIL = 0.3
const VIH = 0.6
const MAX_AMPS = 0.04
/** An Uno's brown-out level: below it the chip is held in reset, V. */
const BROWN_OUT = 2.7
/** A Time run step longer than this is slower than a servo's frames or a button's press, s. */
const COARSE_S = 0.02
/** What the regulator on VIN needs above its 5 V, about. */
const DROPOUT = 1.2

/** Under this name a pin's pulse width goes to inputs that take one. */
const pulseKey = (key: string) => `${key}#pulse`

/** What a signal wire carries: of a pin of such a board into a pulse input, its pulse width. */
export function sentFrom({ schematic }: Pick<SceneDocument, "schematic">, e: SchematicEdge) {
  const defOf = (id: NodeId) => {
    const node = schematic.nodes[id]
    return node && schematic.blockDefs[node.blockDefId]
  }
  if (!defOf(e.source)?.firmware) return e.sourcePort
  const input = defOf(e.target)?.ports.find((p) => p.key === e.targetPort)
  return input?.payload === "pulse" ? pulseKey(e.sourcePort) : e.sourcePort
}

const MODE_LETTER: Record<PinMode, string> = { in: "i", pull: "p", out: "o" }

const modeOf = (c: Instance, n: number | null) =>
  n === null || typeof c.state.modes !== "string" ? "i" : c.state.modes.charAt(n)

/** The board's 5 V: from its 5V pin, from VIN through its regulator, else from its USB plug. */
function supply(c: Instance, r: Pick<Reader, "e">): number {
  if (c.wired?.has("v5")) return Math.max(0, r.e("v5") - r.e("gnd"))
  if (c.wired?.has("vin")) return Math.min(5, Math.max(0, r.e("vin") - r.e("gnd") - DROPOUT))
  return 5
}

function forget(c: Instance): void {
  for (const key of Object.keys(c.state)) delete c.state[key]
  c.machines?.delete(c.node)
}

/** The board's chip in this run: started anew when its program changed. */
function chipOf(c: Instance, firmware: Firmware): AvrBoard | null {
  if (!c.machines) return null
  const held = c.machines.get(c.node)
  if (held && held.program === firmware.flash) return held.board
  const board = new AvrBoard(textToFlash(firmware.flash))
  c.machines.set(c.node, { program: firmware.flash, board })
  return board
}

export function firmwareBehaviour(def: BlockDef, firmware: Firmware): Behaviour {
  const pins = def.ports.flatMap((p) => {
    const [digital, channel] = [pinNumber(p.key), analogChannel(p.key)]
    return digital === null && channel === null
      ? []
      : [{ port: p, digital, channel, circuit: p.direction === "terminal" }]
  })
  const terminals = pins.filter((p) => p.circuit)
  const outputs = pins.filter((p) => p.port.direction === "out")
  const outputKeys = outputs.map((p) => p.port.key)
  return {
    // A steady solve has no time to run in: the board is as it is out of its reset.
    begin: (c) => {
      if (!c.clock) forget(c)
    },
    evaluate: (c) => {
      const out: Record<string, number> = {}
      for (const { port, digital } of outputs) {
        out[port.key] = asNumber(c.state[`duty:${digital}`])
        const pulse = asNumber(c.state[`pulse:${digital}`])
        if (pulse > 0) out[pulseKey(port.key)] = pulse
      }
      return { ...out, ...stepSignals(c.state.rises, outputKeys) }
    },
    stamp: (s, c) => {
      const fromPin = c.wired?.has("v5") === true
      const feed = !fromPin && c.wired?.has("vin") ? "vin" : undefined
      for (const { port, digital } of terminals) {
        const mode = modeOf(c, digital)
        if (mode === "o")
          pushPull(
            s,
            port.key,
            "gnd",
            { supply: fromPin ? "v5" : undefined, feed, vHigh: 5, rOut: R_OUT },
            asNumber(c.state[`duty:${digital}`])
          )
        else if (mode === "p" && fromPin) conductance(s, port.key, "v5", 1 / R_PULL)
        else if (mode === "p")
          twoTerminal(s, port.key, "gnd", (s.e(port.key) - s.e("gnd") - 5) / R_PULL, 1 / R_PULL)
      }
    },
    advance: (c, r, { dt }) => {
      const vcc = supply(c, r)
      if (vcc < BROWN_OUT) return forget(c)
      const board = chipOf(c, firmware)
      if (!board) return
      board.setSupply(vcc)
      const highs = typeof c.state.highs === "string" ? c.state.highs : ""
      const levels = Array.from({ length: PIN_COUNT }, () => "-")
      for (const { port, digital, channel, circuit } of pins) {
        if (port.direction === "out") continue
        // Counts are a share of the reference: half a count up, so that they read back exactly.
        const volts = circuit
          ? r.e(port.key) - r.e("gnd")
          : ((asNumber(r.input(port.key)) + 0.5) / 1024) * vcc
        if (channel !== null) board.setVolts(channel, volts)
        if (digital === null) continue
        const high = volts >= VIH * vcc || (volts > VIL * vcc && highs.charAt(digital) === "1")
        levels[digital] = high ? "1" : "0"
        board.setLevel(digital, high)
      }
      board.run(dt)
      for (const key of Object.keys(c.state)) delete c.state[key]
      c.state.highs = levels.join("")
      c.state.modes = levels.map((_, n) => MODE_LETTER[board.pin(n).mode]).join("")
      for (let n = 0; n < PIN_COUNT; n++) {
        const { duty, pulse } = board.pin(n)
        if (duty > 0) c.state[`duty:${n}`] = duty
        if (pulse > 0) c.state[`pulse:${n}`] = pulse
      }
      const rises = stepsText(board.takeRises())
      if (rises !== null) c.state.rises = rises
      if (board.serial !== "") c.state.serial = board.serial
    },
    check: (c, r) => {
      if (!c.clock)
        return [
          {
            code: "program-idle",
            severity: "info",
            message: `${c.label} runs ${firmware.name} in a Time run or with the power on; until then its pins do nothing.`,
          },
        ]
      const coarse =
        c.clock.dt > COARSE_S
          ? [
              {
                code: "program-step",
                severity: "warning" as const,
                message: `${c.label}'s program sees the circuit only every ${Number(c.clock.dt.toPrecision(3))} s: choose a Time run step of 0.01 s or less.`,
              },
            ]
          : []
      const overloaded = terminals.flatMap(({ port, digital }) => {
        const amps = Math.abs(r.flow(port.key))
        return modeOf(c, digital) === "o" && amps > MAX_AMPS * (1 + 1e-9)
          ? [
              {
                code: "rating",
                severity: "warning" as const,
                message: `${c.label} ${port.name}: ${(amps * 1000).toPrecision(3)} mA is over the ${MAX_AMPS * 1000} mA a pin can take.`,
              },
            ]
          : []
      })
      return [...coarse, ...overloaded]
    },
  }
}
