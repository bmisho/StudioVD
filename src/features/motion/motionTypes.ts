import type { ClearPoint } from "@/core/connectors/cableClearance"
import type { JointSweep } from "@/core/physics/jointSweep"
import type { PhysicsModel } from "@/core/physics/modelTypes"
import type { Part, PartId, SceneDocument } from "@/core/schema"
import type { Solid } from "./solid"

type Doc = Pick<SceneDocument, "parts" | "assets" | "anchors" | "connectors">

/** What a motion check looks at (PLAN 20.2). */
export interface MotionInput {
  doc: Doc
  model: PhysicsModel
  sweep: JointSweep
  from: number
  to: number
  step: number
  /** Overlaps shallower than this are fits and faceting, not collisions, mm. */
  toleranceMm: number
  /** A part's mesh, or null when it has none to check. */
  solid: (part: Part) => Solid | null
  /** The parts as obstacles for cables, at these poses. */
  obstacles: (parts: Record<PartId, Part>) => ClearPoint
}
