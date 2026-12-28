import type { SceneDocument } from "@/core/schema"
import type { HeatSources } from "@/core/sim/analysis/heatSources"
import type { PowerBudget } from "@/core/sim/analysis/powerBudget"
import type { Sweep, SweepSpec } from "@/core/sim/analysis/sweep"
import type { SimResult } from "@/core/sim/engine/results"
import type { TimeRun } from "@/core/sim/engine/timeRun"
import type { Injected, SignalValue } from "@/core/sim/engine/types"
import type { WireRuns } from "@/core/sim/engine/wires"

/** What the solver needs of the document; `wires` are the ones that run in cables. */
export type SolverDocument = Pick<SceneDocument, "schematic" | "simulation"> & { wires: WireRuns }

/** Main thread → solver worker: the schematic and settings, with last solve's memories. */
export interface SimulationRequest {
  id: number
  doc: SolverDocument
  state: Record<string, Record<string, SignalValue>>
  /** What bindings bring in from 3D, sampled as the request went out (PLAN 13.4). */
  injected: Injected
  /** A time run instead of one steady solve (Phase 17): s. */
  run?: { duration: number; dt: number; sampleEvery: number }
  /** Instead: the power budget, now and in the worst case (PLAN 19.5). */
  budget?: true
  /** Instead: the heat each block gives off, now and in the worst case (PLAN 23.1). */
  heat?: true
  /** Instead: a sweep over parameters (PLAN 19.6). */
  sweep?: SweepSpec
}

export type SimulationReply =
  | { id: number; ok: true; result: SimResult; ms: number }
  | { id: number; ok: true; run: TimeRun; ms: number }
  | { id: number; ok: true; budget: PowerBudget; ms: number }
  | { id: number; ok: true; heat: HeatSources; ms: number }
  | { id: number; ok: true; sweep: Sweep; ms: number }
  | { id: number; ok: false; message: string }
