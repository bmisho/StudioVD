import { estimated, standard } from "@/core/generators/common"
import type { EdgeId, SceneDocument } from "@/core/schema"
import type { WireRun, WireRuns } from "@/core/sim/engine/wires"
import { mmToM } from "@/core/units"
import type { Cable } from "./cableMesh"
import { awgConductorMm, WIRE_GAUGES } from "./wireSpecs"

// What a cable is to the circuit (PLAN 20.6): each schematic wire it carries runs its whole
// length once, so a supply and its return are two runs.

/** Annealed copper at 20 °C, Ω·m. */
export const COPPER_OHM_M = 1.7241e-8

/** A in one insulated copper conductor in free air at 30 °C, insulation at its 80 °C limit. */
const FREE_AIR_A: Readonly<Record<number, number>> = {
  16: 19,
  18: 15,
  20: 10,
  22: 8,
  24: 5,
  26: 4,
  28: 3,
  30: 2,
}
/** Two to five current-carrying wires together. */
const PAIRED = 0.8

export const CABLE_WIRE_SOURCES = [
  {
    what: "Copper resistivity",
    source: standard("IACS 100 %: 1.7241 × 10⁻⁸ Ω·m at 20 °C, solid conductor of the AWG diameter"),
  },
  {
    what: "Current ratings",
    source: estimated(
      "Multi/Cable and Remington Industries charts: single conductor in free air, 30 °C ambient, 80 °C insulation (the lower where they differ, 24 AWG); × 0.8 for a pair (Multi/Cable). A guide: wires in a closed box or a bundle carry less",
      "medium"
    ),
  },
]

/** The conductor's gauge: as set, else the hook-up wire nearest the cable's diameter. */
export function cableAwg(c: Pick<Cable, "awg" | "outerMm">): number {
  if (c.awg !== undefined) return c.awg
  return WIRE_GAUGES.reduce((a, b) =>
    Math.abs(b.outerMm - c.outerMm) < Math.abs(a.outerMm - c.outerMm) ? b : a
  ).awg
}

/** Ω of one conductor over the cable's length, at 20 °C. */
export function conductorOhms(c: Pick<Cable, "awg" | "outerMm" | "lengthMm">): number {
  const d = mmToM(awgConductorMm(cableAwg(c)))
  return (COPPER_OHM_M * mmToM(c.lengthMm)) / ((Math.PI / 4) * d * d)
}

/** The most one conductor may carry, A: the user's own, else the chart's; null: not known. */
export function currentLimit(c: Cable): { amps: number; own: boolean } | null {
  if (c.maxCurrentA !== undefined) return { amps: c.maxCurrentA, own: true }
  const chart = FREE_AIR_A[cableAwg(c)]
  return chart === undefined
    ? null
    : { amps: c.conductors === 2 ? chart * PAIRED : chart, own: false }
}

/** The schematic wires that run in cables, as the solver takes them. */
export function wireRuns(doc: Pick<SceneDocument, "connectors">): WireRuns {
  const runs: Record<EdgeId, WireRun> = {}
  for (const c of Object.values(doc.connectors)) {
    if (c.kind !== "cable") continue
    for (const id of c.wires ?? [])
      runs[id] = {
        cable: c.id,
        label: c.name,
        ohms: conductorOhms(c),
        maxAmps: currentLimit(c)?.amps ?? 0,
      }
  }
  return runs
}
