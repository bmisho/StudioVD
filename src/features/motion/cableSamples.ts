import { Box3, Vector3 } from "three"
import { checkCable } from "@/core/connectors/cableChecks"
import { cableLayout, type Cable } from "@/core/connectors/cableMesh"
import { connectorFrames } from "@/core/connectors/frames"
import type { CableTrouble } from "@/core/physics/motionResult"
import { matrixOf, posesAt } from "./motionPoses"
import type { MotionInput } from "./motionTypes"
import type { Solid } from "./solid"

/**
 * The cables with the joint at `q` (PLAN 20.7): each that hangs on a moving part or runs past
 * one, laid again between where its anchors are then and kept out of the parts there.
 */
export function* cablesAt(
  { doc, model, sweep, obstacles }: MotionInput,
  solids: ReadonlyMap<string, Solid>,
  q: number
): Generator<undefined, CableTrouble[]> {
  const cables = Object.values(doc.connectors).filter(
    (c): c is Cable => c.kind === "cable" && c.visible
  )
  if (cables.length === 0) return []
  const parts = { ...doc.parts }
  const near = new Box3()
  for (const [id, pose] of posesAt(doc.parts, model, sweep, q)) {
    const part = parts[id]
    if (part) parts[id] = { ...part, pose }
    const solid = solids.get(id)
    if (solid) near.union(solid.box.clone().applyMatrix4(matrixOf(pose)))
  }
  const clear = obstacles(parts)
  const found: CableTrouble[] = []
  for (const c of cables) {
    const ends = connectorFrames({ anchors: doc.anchors, parts }, c)
    const laid = ends && cableLayout(c, ends)
    if (!ends || !laid) continue
    const reach = new Box3()
    for (const p of laid.points) reach.expandByPoint(new Vector3(...p))
    if (!reach.expandByScalar(c.outerMm).intersectsBox(near)) continue
    for (const issue of checkCable(c, ends, clear).issues) found.push({ cable: c.id, issue })
    yield
  }
  return found
}
