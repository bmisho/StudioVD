import {
  G,
  levelAt,
  orificeFlow,
  standpipeFlow,
  tubeFlow,
  volumeAt,
  type TankShape,
} from "../../hydro"
import { density } from "../fluid"
import { effortSource } from "../stampKit"
import { num, type Behaviour, type Instance, type Stamper } from "../types"
import { nonlinear } from "./fluid"

// Gravity-fed water (Phase 17). Ports are gauge pressures (Pa) and mass flows (kg/s); a head
// of h metres of water is ρ·g·h. Tanks keep their level as state and move it in a time run.

const rhoOf = (c: Instance, port: string) => density(c.media?.[port] ?? "water", 0)

const shapeOf = (c: Instance): TankShape => ({
  area: num(c, "area"),
  height: num(c, "height"),
  mediaHeight: Math.min(num(c, "mediaHeight"), num(c, "height")),
  porosity: num(c, "porosity"),
})

/** The level now: what the last step left, else the level set to start from. */
const levelOf = (c: Instance) =>
  typeof c.state.level === "number" ? c.state.level : Math.min(num(c, "level"), num(c, "height"))

/** Water in the tank, m³; below zero when a step drew a little more than there was. */
const waterIn = (c: Instance) => volumeAt(shapeOf(c), levelOf(c)) - Number(c.state.owedM3 ?? 0)

/** Slower than this is the solver's leakage (gmin), not water, kg/s. */
const STILL = 1e-7

/** An effort source from `port` to the vent, or no flow at all while it is shut. */
function gate(s: Stamper, port: string, head: number, branch: number, shut: boolean) {
  if (!shut) return effortSource(s, port, "vent", head, branch)
  s.flow(port, s.x(branch), [[{ branch }, 1]])
  s.flow("vent", -s.x(branch), [[{ branch }, -1]])
  s.equation(branch, s.x(branch), [[{ branch }, 1]])
}

/**
 * Open tank: water poured in from above meets no pressure (its inlet is at atmosphere); its
 * bottom holds ρ·g·level. A time run moves the level by what flowed in and out, through the
 * media's voids up to their depth; what would rise past the rim spills and is reported.
 * Neither port gives water that is not there: nothing is sucked back up through the inlet
 * (it hangs in air), and an empty tank's bottom lets nothing out.
 */
const tank: Behaviour = {
  grounds: ["vent"],
  branches: () => 2,
  stamp: (s, c) => {
    gate(s, "in", 0, 0, c.state.inletShut === true)
    gate(s, "bottom", rhoOf(c, "bottom") * G * levelOf(c), 1, c.state.dry === true)
  },
  evaluate: (c) => ({ level: levelOf(c) }),
  settle: (c, r) => {
    const [inlet, dry] = [c.state.inletShut === true, c.state.dry === true]
    const pushed = (port: string) => r.e(port) > r.e("vent")
    c.state.inletShut = inlet ? !pushed("in") : r.flow("in") < -STILL
    c.state.dry = waterIn(c) <= 0 && (dry ? !pushed("bottom") : r.flow("bottom") < -STILL)
    return c.state.inletShut !== inlet || c.state.dry !== dry
  },
  advance: (c, r, clock) => {
    if (c.state.dry === true) c.state.ranDry = true
    const rho = rhoOf(c, "bottom")
    const shape = shapeOf(c)
    const inflow = (r.flow("in") + r.flow("bottom")) / rho // m³/s into the tank
    const volume = waterIn(c) + inflow * clock.dt
    c.state.owedM3 = Math.max(0, -volume) // the next inflow makes it good: no water is made
    const level = levelAt(shape, volume)
    if (level > shape.height) {
      c.state.spilledM3 = Number(c.state.spilledM3 ?? 0) + volume - volumeAt(shape, shape.height)
      c.state.level = shape.height
    } else c.state.level = level
  },
  check: (c) => {
    const found: ReturnType<NonNullable<Behaviour["check"]>> = []
    if (Number(c.state.spilledM3 ?? 0) > 0)
      found.push({
        code: "overflow",
        severity: "warning",
        message: `${c.label} overflowed its rim: ${(Number(c.state.spilledM3) * 1000).toFixed(2)} L spilled so far.`,
      })
    if (c.state.dry === true || c.state.ranDry === true)
      found.push({
        code: "dry",
        severity: "warning",
        message: `${c.label} ran dry: a pump drawing from it gets no more than flows in.`,
      })
    return found
  },
}

/** Holes: n·Cd·A·√(2·Δp/ρ) either way. */
const orifice: Behaviour = {
  stamp: (s, c) => {
    const rho = rhoOf(c, "a")
    nonlinear(
      s,
      "a",
      "b",
      (pa, pb) =>
        rho * orificeFlow(num(c, "holes"), num(c, "diameter"), (pa - pb) / (rho * G), num(c, "cd"))
    )
  },
}

/** Overflow pipe: takes water only above its rim, from the tank side's head; drains freely. */
const standpipe: Behaviour = {
  stamp: (s, c) => {
    const rho = rhoOf(c, "a")
    nonlinear(
      s,
      "a",
      "b",
      (pa) => rho * standpipeFlow(num(c, "diameter"), pa / (rho * G) - num(c, "height")) + 1e-9 * pa
    )
  },
}

/** Tube: the head left after lifting the water by its rise drives it against friction. */
const tube: Behaviour = {
  stamp: (s, c) => {
    const rho = rhoOf(c, "a")
    nonlinear(s, "a", "b", (pa, pb) => {
      const head = (pa - pb) / (rho * G) - num(c, "rise")
      return (
        rho *
        tubeFlow(num(c, "length"), num(c, "diameter"), head, num(c, "friction"), num(c, "fittings"))
      )
    })
  },
}

export const HYDRO_BEHAVIOURS: Readonly<Record<string, Behaviour>> = {
  "fluid.tank": tank,
  "fluid.orifice": orifice,
  "fluid.standpipe": standpipe,
  "fluid.tube": tube,
}
