import { add, rotate } from "@/core/math/vec3"
import type { Part, SceneDocument, Vec3 } from "@/core/schema"
import { convexHull2, type GroundPoint } from "./supportPolygon"

/** Points within this distance of the ground plane, above or below, stand on it (PLAN 18.7). */
export const GROUND_CONTACT_MM = 0.5

type ContactSource = Pick<SceneDocument, "assets">

/** Corners of a box as packed xyz. */
const corners = (min: Vec3, max: Vec3): number[] =>
  [min[0], max[0]].flatMap((x) =>
    [min[1], max[1]].flatMap((y) => [min[2], max[2]].flatMap((z) => [x, y, z]))
  )

/**
 * Where a part touches the ground y = 0: the hull of its vertices within `GROUND_CONTACT_MM`
 * of it, or of its box's corners while its mesh is not loaded.
 */
export function groundContacts(
  doc: ContactSource,
  part: Part,
  positions: ArrayLike<number> | null
): GroundPoint[] {
  const asset = Object.hasOwn(doc.assets, part.assetId) ? doc.assets[part.assetId] : undefined
  if (!asset) return []
  const { positionMm, quaternion } = part.pose
  const { min, max } = asset.bboxMm
  const box = corners(min, max)
  const world = (p: ArrayLike<number>, i: number) =>
    add(positionMm, rotate(quaternion, [p[i] ?? 0, p[i + 1] ?? 0, p[i + 2] ?? 0]))
  // Most parts are well above the ground: their box says so without reading the mesh.
  let lowest = Infinity
  for (let i = 0; i < box.length; i += 3) lowest = Math.min(lowest, world(box, i)[1])
  if (lowest > GROUND_CONTACT_MM) return []
  const points = positions ?? box
  const touching: GroundPoint[] = []
  for (let i = 0; i + 2 < points.length; i += 3) {
    const [x, y, z] = world(points, i)
    if (Math.abs(y) <= GROUND_CONTACT_MM) touching.push([x, z])
  }
  return convexHull2(touching)
}
