import { Vector3 } from "three"
import { ConvexHull } from "three/examples/jsm/math/ConvexHull.js"
import type { Surface } from "@/core/thermal/cooling"
import type { PlacedSolid } from "@/features/order/surfacePieces"

/** Points taken for a hull: of a finer mesh, every so many. */
const MAX_POINTS = 5000

/**
 * The outside that cools (PLAN 23.2): the area of the tightest skin round the meshes, their convex
 * hull. Fins and pockets are not counted, since the air in them is hardly fresh.
 */
export function outsideOf(solids: readonly PlacedSolid[], emissivity: number): Surface | null {
  const points: Vector3[] = []
  for (const { solid, world } of solids) {
    const position = solid.geometry.getAttribute("position")
    const stride = Math.max(1, Math.ceil((position.count * solids.length) / MAX_POINTS))
    for (let i = 0; i < position.count; i += stride)
      points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(world))
  }
  if (points.length < 4) return null
  const hull = new ConvexHull().setFromPoints(points)
  const mm2 = hull.faces.reduce((s, f) => s + f.area, 0)
  const ys = points.map((p) => p.y)
  const height = ys.reduce((m, y) => Math.max(m, y), -Infinity) - Math.min(...ys)
  // A flat plate lying down still has an edge to rise along.
  return mm2 > 0 ? { areaM2: mm2 * 1e-6, heightM: Math.max(height, 1) * 1e-3, emissivity } : null
}
