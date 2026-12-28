import { create } from "zustand"
import type { JointSweep } from "@/core/physics/jointSweep"
import type { PhysicsModel } from "@/core/physics/modelTypes"
import type { MotionResult } from "@/core/physics/motionResult"
import type { MateId, SceneDocument } from "@/core/schema"

// A joint's motion check (PLAN 20.3): session state. The result is one object, replaced and
// never edited, and names the document it was worked out from: any later one makes it stale.

export interface MotionRun {
  mate: MateId
  doc: SceneDocument
  model: PhysicsModel
  sweep: JointSweep
  result: MotionResult
  /** Parts whose mesh was not in: checked as their box. */
  boxes: number
}

export interface MotionState {
  /** The mate being checked, and how far along (0 to 1). */
  running: { mate: MateId; progress: number } | null
  run: MotionRun | null
  /** The sample shown in 3D. */
  index: number
  message: string | null
  show: (index: number) => void
}

export const useMotionStore = create<MotionState>()((set, get) => ({
  running: null,
  run: null,
  index: 0,
  message: null,
  show: (index) => {
    const last = (get().run?.result.samples.length ?? 1) - 1
    set({ index: Math.max(0, Math.min(last, Math.round(index))) })
  },
}))

export const clearMotion = (): void =>
  useMotionStore.setState({ running: null, run: null, index: 0, message: null })
