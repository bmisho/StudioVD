import type { Medium } from "@/core/schema"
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
import { num, type Behaviour, type Instance } from "../types"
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

/**
 * Open tank: water poured in from above meets no pressure (its inlet is at atmosphere); its
 * bottom holds ρ·g·level. A time run moves the level by what flowed in and out, through the
 * media's voids up to their depth; what would rise past the rim spills and is reported.
 */
const tank: Behaviour = {
  grounds: ["vent"],
  branches: () => 2,
  stamp: (s, c) => {
    effortSource(s, "in", "vent", 0, 0)
    effortSource(s, "bottom", "vent", rhoOf(c, "bottom") * G * levelOf(c), 1)
  },
  evaluate: (c) => ({ level: levelOf(c) }),
  advance: (c, r, clock) => {
    const rho = rhoOf(c, "bottom")
    const shape = shapeOf(c)
    const inflow = (r.flow("in") + r.flow("bottom")) / rho // m³/s into the tank
    const volume = volumeAt(shape, levelOf(c)) + inflow * clock.dt
    const level = levelAt(shape, volume)
    if (level > shape.height) {
      c.state.spilledM3 = Number(c.state.spilledM3 ?? 0) + volume - volumeAt(shape, shape.height)
      c.state.level = shape.height
    } else c.state.level = Math.max(0, level)
  },
  check: (c) =>
    Number(c.state.spilledM3 ?? 0) > 0
      ? [
          {
            code: "overflow",
            severity: "warning",
            message: `${c.label} overflowed its rim: ${(Number(c.state.spilledM3) * 1000).toFixed(2)} L spilled so far.`,
          },
        ]
      : [],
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
