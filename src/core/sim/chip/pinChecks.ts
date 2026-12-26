import type { PinSpec } from "@/core/schema/chip"
import { quantity } from "../format"
import type { Diagnostic } from "../engine/types"

type Finding = Omit<Diagnostic, "nodes">

/** Below this a supply is off, not low. */
const OFF_VOLTS = 0.1

/** What is wrong at a pin on the solved circuit: `v` against ground, `i` into the pin. */
export function checkPin(
  name: string,
  pin: PinSpec,
  at: { v: number; i: number; value: number; supply: number | undefined }
): Finding[] {
  const V = (x: number) => quantity(x, "V")
  const A = (x: number) => quantity(x, "A")
  const say = (code: string, message: string, severity: Finding["severity"] = "warning") => [
    { code, severity, message: `${name} ${message}` },
  ]
  switch (pin.kind) {
    case "power":
      if (at.v > pin.vMax) return say("rating", `is at ${V(at.v)}, over its ${V(pin.vMax)}.`)
      if (at.v < -OFF_VOLTS) return say("rating", `is at ${V(at.v)}: the supply is reversed.`)
      if (pin.vMin > 0 && at.v < OFF_VOLTS) return say("unpowered", "has no supply.", "info")
      if (at.v < pin.vMin)
        return say("brownout", `is at ${V(at.v)}, under the ${V(pin.vMin)} it needs (brownout).`)
      return []
    case "digitalIn":
      return at.v > pin.vil && at.v < pin.vih
        ? say("undefined-level", `is at ${V(at.v)}, between low and high: it keeps its last level.`)
        : []
    case "digitalOut":
    case "analogOut": {
      const over =
        pin.iMax > 0 && Math.abs(at.i) > pin.iMax
          ? say("rating", `carries ${A(Math.abs(at.i))}, over its ${A(pin.iMax)}.`)
          : []
      const clipped =
        pin.kind === "analogOut" &&
        at.supply !== undefined &&
        at.supply > OFF_VOLTS &&
        (at.value > at.supply + 1e-6 || at.value < -1e-6)
      return clipped ? [...over, ...say("clipping", `cannot reach ${V(at.value)}.`)] : over
    }
    case "currentSink":
      return at.value > 0 && at.v < pin.compliance
        ? say("compliance", `has ${V(at.v)}, under the ${V(pin.compliance)} it needs.`)
        : []
    default:
      return []
  }
}
