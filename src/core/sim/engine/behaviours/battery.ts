import { clockText } from "../../format"
import { cellVoltage } from "../../ocv"
import { effortSource, twoTerminal } from "../stampKit"
import { num, type Behaviour, type Instance, type Reader } from "../types"
import { rated, SHORT } from "./ratings"

// A battery (PLAN 11.3, 19.2): its open-circuit voltage behind its internal resistance. With a
// capacity set, a time run counts the charge that leaves it (state `charge`, 0 to 1).

const HOUR = 3600

/** The charge now: what the last step left, else the one set in its properties. */
export const chargeOf = (c: Instance): number =>
  typeof c.state.charge === "number" ? c.state.charge : num(c, "charge")

/** Its chemistry's curve at the charge now, else the fixed voltage. */
function emfOf(c: Instance): number {
  const cell = cellVoltage(c.params.chemistry, chargeOf(c))
  return cell === null ? num(c, "emf") : cell * num(c, "cells")
}

const delivered = (r: Reader) => -r.flow("pos")

export const battery: Behaviour = {
  // A source behind a resistance (Norton), or ideal when the resistance is 0.
  branches: (c) => (num(c, "rInternal") > SHORT ? 0 : 1),
  stamp: (s, c) => {
    const [emf, r] = [emfOf(c), num(c, "rInternal")]
    if (r > SHORT) twoTerminal(s, "pos", "neg", (s.e("pos") - s.e("neg") - emf) / r, 1 / r)
    else effortSource(s, "pos", "neg", emf, 0)
  },
  evaluate: (c): Record<string, number> => (num(c, "capacity") > 0 ? { charge: chargeOf(c) } : {}),
  advance: (c, r, clock) => {
    const capacity = num(c, "capacity") * HOUR // coulombs
    if (capacity <= 0) return
    const left = chargeOf(c) - (delivered(r) * clock.dt) / capacity
    c.state.charge = Math.min(1, Math.max(0, left))
    if (left <= 0 && c.state.emptyAt === undefined) c.state.emptyAt = clock.time + clock.dt
  },
  check: (c, r) => {
    const found: ReturnType<NonNullable<Behaviour["check"]>> = []
    const limit = num(c, "maxC") * num(c, "capacity")
    const i = delivered(r)
    if (limit > 0 && i > limit)
      found.push({
        code: "rating",
        severity: "warning",
        message: `${c.label}: ${rated("current", i, "A", limit)}`,
      })
    if (num(c, "capacity") > 0 && chargeOf(c) <= 0)
      found.push({
        code: "empty",
        severity: "warning",
        message:
          typeof c.state.emptyAt === "number"
            ? `${c.label} ran empty after ${clockText(c.state.emptyAt)}: what follows is not real.`
            : `${c.label} is empty.`,
      })
    return found
  },
}
