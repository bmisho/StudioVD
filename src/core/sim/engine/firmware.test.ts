import { describe, expect, it } from "vitest"
import type { NodeId, SceneDocument } from "@/core/schema"
import { withPinRole } from "../firmware/boardPins"
import { flashToText } from "../firmware/flash"
import { parseIntelHex } from "../firmware/intelHex"
import servoKnob from "../firmware/samples/servoKnob.hex?raw"
import { simulate } from "./simulate"
import { schematic, type Builder } from "./testing"
import { runTime } from "./timeRun"

// A compiled program in a circuit (PLAN 25.6): samples/servoKnob.c on an Uno.

const hex = parseIntelHex(servoKnob)
const flash = hex.ok ? flashToText(hex.flash) : ""

function defOf(doc: SceneDocument, node: NodeId) {
  const def = doc.schematic.blockDefs[doc.schematic.nodes[node]?.blockDefId ?? ("" as never)]
  if (!def) throw new Error("no board")
  return def
}

/** An Uno with the program and `circuit` pins wired as pins. */
function uno(b: Builder, circuit: string[] = []) {
  const node = b.block("mcu.arduinoUno@1")
  const def = defOf(b.doc, node)
  def.firmware = { name: "servoKnob.hex", flash }
  for (const key of circuit) def.ports = withPinRole(def, key, "circuit")
  return node
}

const run = (b: Builder, duration: number, dt = 0.01) =>
  runTime(b.doc, { duration, dt, sampleEvery: dt })

describe("a board running its compiled program", () => {
  it("turns a knob's voltage into a servo's pulse, a duty into a driver", () => {
    const b = schematic()
    const board = uno(b, ["A0"])
    const bat = b.block("electrical.battery@1", { emf: 5, rInternal: 0 })
    const gnd = b.block("electrical.ground@1")
    const pot = b.block("electrical.potentiometer@1", { position: 0.252 })
    const servo = b.block("electromech.servo@1")
    const probe = b.block("data.probe@1")
    b.wire(bat, "neg", gnd, "gnd")
    b.wire(board, "gnd", gnd, "gnd")
    b.wire(bat, "pos", board, "v5")
    b.wire(pot, "a", gnd, "gnd")
    b.wire(bat, "pos", pot, "b")
    b.wire(pot, "wiper", board, "A0")
    b.wire(board, "D9", servo, "command")
    b.wire(board, "D5", probe, "value")
    const r = run(b, 0.2)
    expect(r.completed).toBe(true)
    const last = r.samples.at(-1)
    // 0.252 · 1024 is 258 counts: 1000 + 258/1023 · 1000 µs.
    expect(last?.signals[`${servo}/command`]).toBeCloseTo(1.2522e-3, 6)
    expect(Object.keys(last?.signals ?? {}).filter((id) => id.includes("#"))).toEqual([])
    expect(last?.signals[`${board}/D9`]).toBeCloseTo(0.0626, 3)
    expect(last?.signals[`${probe}/value`]).toBeCloseTo(0.25, 2)
    expect(last?.state[board]?.serial).toBe("knob 258\r\n".repeat(2))
    expect(last?.diagnostics).toEqual([])
    // A result goes to another thread: nothing in it may be a live chip.
    expect(() => structuredClone(r)).not.toThrow()
    // The same document gives the same run.
    expect(run(b, 0.2).samples.at(-1)?.signals).toEqual(last?.signals)
  })

  /** A button from D2 to ground, an LED behind 150 Ω on D13, with the board's supply. */
  function button(closed: boolean, supply: "v5" | "vin" | null, ohms = 150) {
    const b = schematic()
    const board = uno(b, ["D2", "D13"])
    const gnd = b.block("electrical.ground@1")
    const sw = b.block("electrical.switch@1", { closed })
    const res = b.block("electrical.resistor@1", { resistance: ohms })
    const led = b.block("electrical.led@1")
    b.wire(board, "gnd", gnd, "gnd")
    b.wire(board, "D2", sw, "a")
    b.wire(sw, "b", gnd, "gnd")
    b.wire(board, "D13", res, "a")
    b.wire(res, "b", led, "anode")
    b.wire(led, "cathode", gnd, "gnd")
    const bat = b.block("electrical.battery@1", { emf: supply === "vin" ? 9 : 5, rInternal: 0 })
    b.wire(bat, "neg", gnd, "gnd")
    if (supply) b.wire(bat, "pos", board, supply)
    return { last: run(b, 0.05).samples.at(-1), board, bat, led }
  }

  it.each(["v5", "vin", null] as const)("lights an LED from a button, supplied by %s", (from) => {
    const open = button(false, from)
    // Nothing but the pull-up on D2: it reads the supply.
    expect(open.last?.ports[`${open.board}/D2`]?.effort).toBeCloseTo(5, 2)
    expect(open.last?.ports[`${open.led}/anode`]?.flow ?? 1).toBeLessThan(1e-6)
    const pressed = button(true, from)
    const amps = pressed.last?.ports[`${pressed.led}/anode`]?.flow ?? 0
    // 5 V behind 25 Ω and 150 Ω into a red LED: about (5 − 2)/175 A.
    expect(amps).toBeGreaterThan(0.015)
    expect(amps).toBeLessThan(0.02)
    if (from) {
      // Its supply gives what the LED and the pull-up (5 V over 35 kΩ) take.
      const given = -(pressed.last?.ports[`${pressed.bat}/pos`]?.flow ?? 0)
      expect(given).toBeCloseTo(amps + (from === "v5" ? 5 / 35e3 : 0), 5)
    }
    expect(pressed.last?.diagnostics.filter((d) => d.severity !== "info")).toEqual([])
  })

  it("warns when a pin gives more than it can", () => {
    const { last } = button(true, "v5", 1)
    expect(last?.diagnostics.map((d) => d.code)).toContain("rating")
  })

  it("stays in reset on a supply that is off, and starts when it comes on", () => {
    const b = schematic()
    const board = uno(b)
    const gnd = b.block("electrical.ground@1")
    const bat = b.block("electrical.battery@1", { emf: 2, rInternal: 0 })
    b.wire(bat, "neg", gnd, "gnd")
    b.wire(board, "gnd", gnd, "gnd")
    b.wire(bat, "pos", board, "v5")
    expect(run(b, 0.1).samples.at(-1)?.state[board]).toEqual({})
    const battery = b.doc.schematic.nodes[bat]
    if (battery) battery.paramValues.emf = 5
    expect(run(b, 0.1).samples.at(-1)?.state[board]?.modes).toBeDefined()
  })

  it("warns when a time run's step is too long for a program", () => {
    const b = schematic()
    uno(b)
    const codes = (dt: number) =>
      run(b, 0.5, dt)
        .samples.at(-1)
        ?.diagnostics.map((d) => d.code)
    expect(codes(0.5)).toEqual(["program-step"])
    expect(codes(0.02)).toEqual([])
  })

  it("does nothing in a steady solve, and says when it will", () => {
    const b = schematic()
    const board = uno(b)
    const r = simulate(b.doc)
    expect(r.signals[`${board}/D5`]).toBe(0)
    expect(r.diagnostics.map((d) => [d.code, d.severity])).toEqual([["program-idle", "info"]])
  })
})
