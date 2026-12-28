import type { Matrix4 } from "three"
import { DoubleSide, Ray, Vector3, type Box3, type BufferGeometry } from "three"
import type { HitPointInfo, MeshBVH } from "three-mesh-bvh"
import { ensureBoundsTree } from "@/features/viewport/picking/bvh"

/** A part's mesh with its BVH, asked about in its own coordinates. */
export interface Solid {
  geometry: BufferGeometry
  tree: MeshBVH
  box: Box3
}

export function solidOf(geometry: BufferGeometry): Solid | null {
  ensureBoundsTree(geometry)
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const { boundsTree: tree, boundingBox: box } = geometry
  return tree && box ? { geometry, tree, box } : null
}

// Askew, so a ray from a point on a grid of vertices rarely runs along a face or an edge.
const ASKEW = [
  new Vector3(0.5773, 0.6131, 0.5391).normalize(),
  new Vector3(-0.4127, 0.7019, -0.5803).normalize(),
  new Vector3(0.2411, -0.5303, 0.8128).normalize(),
] as const
const ray = new Ray()
const hit: HitPointInfo = { point: new Vector3(), distance: 0, faceIndex: 0 }

/** Whether the first face met from `p` along `dir` is seen from its back: `p` is inside. */
function leaves(s: Solid, p: Vector3, dir: Vector3): boolean {
  ray.origin.copy(p)
  ray.direction.copy(dir)
  const first = s.tree.raycastFirst(ray, DoubleSide)
  return first?.face ? first.face.normal.dot(dir) > 0 : false
}

/** How deep `p` (in the solid's coordinates) is inside it, mm; 0 on or outside its surface. */
export function depthAt(s: Solid, p: Vector3): number {
  if (!s.box.containsPoint(p)) return 0
  const [a, b, c] = ASKEW
  const first = leaves(s, p, a)
  // Two rays out of three: one can slip through a crack or along an edge.
  const inside = first === leaves(s, p, b) ? first : leaves(s, p, c)
  if (!inside) return 0
  return s.tree.closestPointToPoint(p, hit) ? hit.distance : 0
}

/** The segment `a`-`b` cut where it crosses the surface, as spans of its parameter (0 to 1). */
export function cutSpans(s: Solid, a: Vector3, b: Vector3): [number, number][] {
  const dir = new Vector3().subVectors(b, a)
  const length = dir.length()
  if (length < 1e-9) return []
  dir.divideScalar(length)
  const cuts = s.tree
    .raycast(new Ray(a, dir), DoubleSide)
    .flatMap((h) => (h.distance > 0 && h.distance < length ? [h.distance / length] : []))
    .sort((x, y) => x - y)
  const stops = [0, ...cuts, 1]
  return stops.slice(1).flatMap((t, i): [number, number][] => {
    const from = stops[i] ?? 0
    return t - from > 1e-6 ? [[from, t]] : []
  })
}

/** Whether the two surfaces cross or touch; `bToA` takes b's coordinates to a's. */
export const surfacesMeet = (a: Solid, b: Solid, bToA: Matrix4): boolean =>
  a.tree.intersectsGeometry(b.geometry, bToA)
