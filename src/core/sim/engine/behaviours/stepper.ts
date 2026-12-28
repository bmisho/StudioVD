import { conductance } from "../stampKit"
import { MOVES } from "../stepperLinks"
import { asNumber, num, type Behaviour, type Instance, type Reader } from "../types"
import { hold, holdCheck, holdSettle } from "./hold"

// A stepper (PLAN 12.7, 26.2): its coils are resistors, its shaft holds up to the torque their
// current gives, and in a run it goes where its driver's steps say. A load that needs more pulls
// it off its step: the rotor then falls into the next place that fits, four full steps away.

/** Steps in a turn of the electrical angle: the places a rotor can fall into are this far apart. */
const CYCLE = 4

const at = (c: Instance, key: string) => Number(c.state[key] ?? 0)

/** Where its driver has sent it once this step of the run is over, rad from where it began. */
const target = (c: Instance, r: Reader) =>
  at(c, "target") + asNumber(r.input(MOVES)) * num(c, "stepAngle")

/** What it turns at to be there by the end of the step. */
const speed = (c: Instance, r: Reader) =>
  c.clock ? (target(c, r) - at(c, "angle")) / c.clock.dt : 0

export const stepper: Behaviour = {
  branches: () => 1,
  stamp: (s, c, r) => {
    const ohms = Math.max(num(c, "phaseResistance"), 1e-3)
    conductance(s, "aPos", "aNeg", 1 / ohms)
    conductance(s, "bPos", "bNeg", 1 / ohms)
    const available = at(c, "available")
    hold(s, c, available, available > 0, speed(c, r))
  },
  settle: (c, r) => {
    const rp = Math.max(num(c, "phaseResistance"), 1e-3)
    const amps =
      Math.max(Math.abs(r.e("aPos") - r.e("aNeg")), Math.abs(r.e("bPos") - r.e("bNeg"))) / rp
    const share = Math.min(1, amps / Math.max(num(c, "ratedCurrent"), 1e-9))
    // Torque grows with current; a tenth of the rated current is too little to hold.
    const available = share >= 0.1 ? num(c, "holdingTorque") * share : 0
    const was = at(c, "available")
    c.state.available = available
    const changed = Math.abs(available - was) > 1e-9 * Math.max(1, available)
    return holdSettle(c, r, available, available > 0, speed(c, r)) || changed
  },
  advance: (c, r, { dt }) => {
    const angle = at(c, "angle") + (r.e("shaft") - r.e("frame")) * dt
    const cycle = CYCLE * num(c, "stepAngle")
    let next = target(c, r)
    if (at(c, "available") <= 0 || cycle <= 0)
      next = angle // no current: it stays where it is turned to
    else {
      const slipped = Math.round((next - angle) / cycle)
      next -= slipped * cycle
      if (slipped !== 0) c.state.lost = at(c, "lost") + CYCLE * Math.abs(slipped)
    }
    c.state.angle = angle
    c.state.target = next
  },
  check: (c) => [
    ...holdCheck(c),
    ...(at(c, "lost") > 0
      ? [
          {
            code: "lost-steps",
            severity: "warning" as const,
            message: `${c.label} lost ${at(c, "lost")} steps so far: the load needed more torque than it has, and its program does not know.`,
          },
        ]
      : []),
  ],
}
