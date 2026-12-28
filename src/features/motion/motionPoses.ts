import { Matrix4, Quaternion, Vector3 } from "three"
import { compose, fromPose, toPose } from "@/core/math/rigid"
import type { JointSweep } from "@/core/physics/jointSweep"
import type { PhysicsModel } from "@/core/physics/modelTypes"
import type { Part, PartId, Pose } from "@/core/schema"

export const matrixOf = ({ positionMm, quaternion }: Pose) =>
  new Matrix4().compose(
    new Vector3(...positionMm),
    new Quaternion(...quaternion),
    new Vector3(1, 1, 1)
  )

/** The moving parts' poses with the joint at `q`. */
export function posesAt(
  parts: Record<PartId, Part>,
  model: PhysicsModel,
  sweep: JointSweep,
  q: number
): Map<PartId, Pose> {
  const motion = sweep.motion(q)
  const out = new Map<PartId, Pose>()
  for (const body of model.bodies) {
    const m = motion.get(body.id)
    if (!m) continue
    for (const { partId } of body.parts) {
      const part = parts[partId]
      if (part) out.set(partId, toPose(compose(m, fromPose(part.pose))))
    }
  }
  return out
}
