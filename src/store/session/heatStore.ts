import { create } from "zustand"
import type { SceneDocument } from "@/core/schema"
import type { HeatSource } from "@/core/sim/analysis/heatSources"
import type { HeatCase, HeatReport } from "@/core/thermal/heatReport"

// The heat check (PLAN 23.5): session state. The result names the document it was worked out from;
// any change to it, in 3D or in the schematic, makes it stale.

export interface HeatRun {
  doc: SceneDocument
  report: HeatReport
  /** False when the circuit does not solve, now or at worst. */
  solved: boolean
  /** Blocks that give off heat and have no part in 3D. */
  unplaced: HeatSource[]
  /** Parts whose mesh was not in: taken as their box. */
  boxed: number
  /** Temperature of each part that has one, °C. */
  parts: Record<HeatCase, Record<string, number>>
}

export interface HeatState {
  running: boolean
  run: HeatRun | null
  /** Which case the 3D view is coloured by. */
  view: HeatCase | null
  message: string | null
}

export const useHeatStore = create<HeatState>()(() => ({
  running: false,
  run: null,
  view: null,
  message: null,
}))

export const clearHeat = (): void =>
  useHeatStore.setState({ running: false, run: null, view: null, message: null })

/** The scale the parts are coloured on, from the room to the hottest at worst; 10 K at least. */
export const heatScale = ({ report }: HeatRun): [low: number, high: number] => [
  report.roomC,
  report.rows.reduce((m, r) => Math.max(m, r.celsius.worst, r.celsius.now), report.roomC + 10),
]
