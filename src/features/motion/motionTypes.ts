import type { CableIssue } from "@/core/connectors/cableChecks"
import type { ClearPoint } from "@/core/connectors/cableClearance"
import type { JointSweep } from "@/core/physics/jointSweep"
import type { PhysicsModel } from "@/core/physics/modelTypes"
import type { ConnectorId, MateId, Part, PartId, SceneDocument } from "@/core/schema"
import type { Overlap } from "./meshOverlap"
import type { Solid } from "./solid"

type Doc = Pick<SceneDocument, "parts" | "assets" | "anchors" | "connectors">

export interface Clash extends Overlap {
  a: PartId
  b: PartId
}
export interface CableTrouble {
  cable: ConnectorId
  issue: CableIssue
}

/** The joint at one coordinate. */
export interface MotionSample {
  q: number
  clashes: Clash[]
  cables: CableTrouble[]
  /** Coupled joints past their limits. */
  overLimits: MateId[]
}

export interface MotionResult {
  samples: MotionSample[]
  /** What was already so at the design pose, and so is not counted in the samples. */
  before: Pick<MotionSample, "clashes" | "cables">
  /** Where nothing collides, around the design pose; its ends are the range's or a clash's. */
  free: { min: number; max: number; hitsMin: boolean; hitsMax: boolean }
  /** Moving parts, in the order the ghosts are drawn. */
  moving: PartId[]
}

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
