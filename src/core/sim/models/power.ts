import type { ParamDef } from "@/core/schema/schematic"
import { CHEMISTRIES } from "../ocv"
import { choice, num, pin, type ModelDef } from "./define"

const chemistry: ParamDef = {
  ...choice("chemistry", "Chemistry", [...CHEMISTRIES], "fixed"),
  source: {
    kind: "measured",
    note: "Fixed uses the voltage above. Li-ion: Chen & Rincón-Mora 2006, one polymer cell. Lead-acid: Victron's rested voltages. Other chemistries have no sourced curve yet",
    confidence: "medium",
  },
}

/** Power sources and conversion (PLAN 11.3, 19.1, 19.2). A limit of 0 is not set. */
export const POWER: ModelDef[] = [
  {
    id: "electrical.battery",
    major: 1,
    name: "Battery",
    summary: "A cell or pack: EMF behind an internal resistance",
    category: "electrical",
    symbol: "battery",
    ports: [pin("pos", "+"), pin("neg", "−", "right")],
    params: [
      num("emf", "Voltage", "V", 9, { min: 0, max: 1000 }),
      num("rInternal", "Internal resistance", "Ω", 1, { min: 0, max: 1e6 }, true),
      num("capacity", "Capacity, 0 = not set", "A·h", 0, { min: 0, max: 1e5 }),
      num("maxC", "Continuous C-rate, 0 = not set", "1/h", 0, { min: 0, max: 1000 }),
      num("charge", "Charge at the start, 0 to 1", "1", 1, { min: 0, max: 1 }),
      chemistry,
      num("cells", "Cells in series (with a chemistry)", "1", 1, { min: 1, max: 400 }),
    ],
  },
  {
    id: "electrical.supply",
    major: 1,
    name: "Bench supply",
    summary: "A voltage source with a current limit",
    category: "electrical",
    symbol: "supply",
    ports: [pin("pos", "+"), pin("neg", "−", "right")],
    params: [
      num("voltage", "Voltage", "V", 5, { min: 0, max: 1000 }),
      num("currentLimit", "Current limit", "A", 1, { min: 0, max: 1000 }),
    ],
  },
  {
    id: "electrical.converter",
    major: 1,
    name: "Switching converter",
    summary: "Buck, boost or buck-boost: holds its output voltage, averaged (no ripple)",
    category: "electrical",
    symbol: "converter",
    ports: [pin("vin", "IN"), pin("gnd", "GND", "bottom"), pin("out", "OUT", "right")],
    params: [
      choice("topology", "Type", ["buck", "boost", "buck-boost"], "buck"),
      num("vout", "Output voltage", "V", 5, { min: 0.1, max: 1000 }),
      num("currentLimit", "Output current limit", "A", 3, { min: 1e-3, max: 1000 }, true),
      num("efficiency", "Efficiency, 0 to 1", "1", 0.9, { min: 0.05, max: 1 }, true),
      num("quiescent", "Quiescent current", "A", 0.005, { min: 0, max: 10 }, true),
      num("vinMin", "Minimum input", "V", 4.5, { min: 0, max: 1000 }, true),
      num("vinMax", "Maximum input, 0 = not set", "V", 40, { min: 0, max: 1000 }, true),
    ],
  },
]
