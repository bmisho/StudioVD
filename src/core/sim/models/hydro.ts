import { num, signal, terminal, type ModelDef } from "./define"

const water = (key: string, name: string, side?: "left" | "right") =>
  terminal(key, name, "fluid", "Pa", { medium: "water", ...(side ? { side } : {}) })

/**
 * Gravity-fed water (Phase 17): open tanks that fill and drain in a time run, the holes and
 * pipes between them. Pressures are gauge at the block's ports; flows are mass flows.
 */
export const HYDRO: ModelDef[] = [
  {
    id: "fluid.tank",
    major: 1,
    name: "Open tank",
    summary: "A tray or reservoir: its level rises and falls in a time run, media and all",
    category: "fluid",
    symbol: "tank",
    ports: [
      water("in", "Fill (from above)"),
      water("bottom", "Bottom", "right"),
      water("vent", "Atmosphere"),
      signal("out", "level", "Level", "data", "m"),
    ],
    params: [
      num("area", "Floor area", "m²", 0.2109, { min: 1e-4, max: 100 }),
      num("height", "Height to the rim", "m", 0.22, { min: 0.001, max: 50 }),
      num("level", "Level at the start", "m", 0, { min: 0, max: 50 }),
      num("mediaHeight", "Media depth (clay pebbles…)", "m", 0, { min: 0, max: 50 }),
      num("porosity", "Media void share", "", 0.45, { min: 0.01, max: 1 }),
    ],
  },
  {
    id: "fluid.orifice",
    major: 1,
    name: "Holes",
    summary: "Bleed or drain holes: flow from the head over them, Q = n·Cd·A·√(2gh)",
    category: "fluid",
    symbol: "orifice",
    ports: [water("a", "Upstream"), water("b", "Downstream", "right")],
    params: [
      num("holes", "Number of holes", "", 2, { min: 0, max: 1000 }),
      num("diameter", "Hole diameter", "m", 0.003, { min: 1e-4, max: 1 }),
      num("cd", "Discharge coefficient", "", 0.61, { min: 0.1, max: 1 }, true),
    ],
  },
  {
    id: "fluid.standpipe",
    major: 1,
    name: "Standpipe",
    summary: "Overflow pipe: nothing below its rim, a weir then a drowned mouth above it",
    category: "fluid",
    symbol: "standpipe",
    ports: [water("a", "Tank side"), water("b", "Outlet", "right")],
    params: [
      num("diameter", "Inner diameter", "m", 0.02, { min: 1e-3, max: 1 }),
      num("height", "Rim above the tank floor", "m", 0.15, { min: 0, max: 50 }),
    ],
  },
  {
    id: "fluid.tube",
    major: 1,
    name: "Tube",
    summary: "A hose or pipe: its rise, friction and fittings",
    category: "fluid",
    symbol: "restriction",
    ports: [water("a", "In"), water("b", "Out", "right")],
    params: [
      num("length", "Length", "m", 1, { min: 0, max: 1000 }),
      num("diameter", "Inner diameter", "m", 0.012, { min: 1e-3, max: 1 }),
      num("rise", "Outlet above inlet", "m", 0, { min: -1000, max: 1000 }),
      num("friction", "Darcy friction factor", "", 0.03, { min: 0.005, max: 0.2 }, true),
      num("fittings", "Fitting losses (K)", "", 1.5, { min: 0, max: 100 }, true),
    ],
  },
]
