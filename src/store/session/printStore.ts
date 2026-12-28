import { create } from "zustand"
import type { BedFit } from "@/core/print/bedFit"
import type { BuildUp } from "@/core/print/overhang"
import type { PrintProcess } from "@/core/print/printLimits"
import type { AssetId, PartId, Vec3 } from "@/core/schema"

// A part's print check (PLAN 21.6): session state. The result names the asset it was worked out
// from: the geometry of an asset never changes, so moving or renaming the part keeps it true.

export interface HoleGroup {
  diameterMm: number
  count: number
  suits: string[]
  tooSmall: boolean
}

export interface PrintRun {
  part: PartId
  asset: AssetId
  process: PrintProcess
  minWallMm: number
  up: BuildUp
  upVector: Vec3
  /** Where the arrow that shows it stands: on a corner of the part's top. */
  arrowAt: Vec3
  /** Whether `up` was picked as the best of six. */
  best: boolean
  fit: BedFit
  /** Area that needs support; 0 when nothing hangs. */
  supportMm2: number
  /** Null when no wall is under the limit. */
  thinnestMm: number | null
  holes: HoleGroup[]
  watertight: boolean
}

export interface PrintState {
  running: { part: PartId; progress: number } | null
  run: PrintRun | null
  message: string | null
}

export const usePrintStore = create<PrintState>()(() => ({
  running: null,
  run: null,
  message: null,
}))

export const clearPrint = (): void =>
  usePrintStore.setState({ running: null, run: null, message: null })
