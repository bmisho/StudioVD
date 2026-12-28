import type { BlockDef } from "@/core/schema"
import { isDriven, type Chip } from "@/core/schema/chip"
import { checkPin } from "../../chip/pinChecks"
import { stampPin } from "../../chip/pinLaws"
import { asNumber, type Behaviour } from "../types"
import { levelBefore, programCore } from "./programCore"

/** What the program set a driven pin to; never the pin's own id, which is a circuit's port. */
const driveKey = (pin: string) => `set:${pin}`

/**
 * A chip (PLAN 17.8): its program reads the input pins (digital ones as bools, the others in
 * volts against ground) and sets what the output pins drive; the pins' kinds do the circuit.
 */
export function chipBehaviour(def: BlockDef, chip: Chip): Behaviour {
  const pins = Object.entries(chip.pins)
  const gnd = pins.find(([, p]) => p.kind === "ground")?.[0]
  const nameOf = new Map(def.ports.map((p) => [p.key, p.name]))
  const outputs = new Set(def.ports.filter((p) => p.direction === "out").map((p) => p.key))
  const core = programCore(def, {
    read: (c, r, values) => {
      const ground = gnd === undefined ? 0 : r.e(gnd)
      for (const [key, pin] of pins) {
        if (pin.kind === "ground" || isDriven(chip, key)) continue
        const v = r.e(key) - ground
        if (pin.kind !== "digitalIn") values.set(key, v)
        else values.set(key, v >= pin.vih || (v > pin.vil && levelBefore(c, key)))
      }
    },
    hand: (name) => (outputs.has(name) ? name : isDriven(chip, name) ? driveKey(name) : null),
    remember: pins.filter(([, p]) => p.kind === "digitalIn").map(([key]) => key),
  })
  return {
    ...core,
    stamp: (s, _c, r) => {
      if (gnd === undefined) return
      for (const [key, pin] of pins) stampPin(s, key, pin, gnd, asNumber(r.own(driveKey(key))))
    },
    check: (c, r) => {
      if (gnd === undefined) return core.check(c, r)
      const volts = (key: string) => r.e(key) - r.e(gnd)
      return [
        ...core.check(c, r),
        ...pins.flatMap(([key, pin]) =>
          checkPin(`${c.label} ${nameOf.get(key) ?? key}`, pin, {
            v: volts(key),
            i: r.flow(key),
            value: asNumber(r.own(driveKey(key))),
            supply: "supply" in pin && pin.supply !== undefined ? volts(pin.supply) : undefined,
          })
        ),
      ]
    },
  }
}
