import { dot, sub } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"

type Flat = readonly [number, number]

/** Triangles as loose corners in the world, 9 numbers each. */
export type LooseTriangles = ArrayLike<number>

const flat = (p: Vec3, u: Vec3, v: Vec3): Flat => [dot(p, u), dot(p, v)]

/** Distance from the origin to a segment. */
function toSegment(a: Flat, b: Flat): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const l2 = dx * dx + dy * dy
  const t = l2 > 0 ? Math.min(Math.max(-(a[0] * dx + a[1] * dy) / l2, 0), 1) : 0
  return Math.hypot(a[0] + t * dx, a[1] + t * dy)
}

/** Distance from the origin to a convex polygon; 0 inside it. */
function toPolygon(points: readonly Flat[]): number {
  let [left, right] = [false, false]
  let nearest = Infinity
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length] ?? a
    nearest = Math.min(nearest, toSegment(a, b))
    const side = a[0] * b[1] - a[1] * b[0]
    if (side > 1e-12) left = true
    if (side < -1e-12) right = true
  })
  return points.length > 2 && left !== right ? 0 : nearest
}

/** The part of a triangle between heights `lo` and `hi` along the axis, seen along it. */
function sliced(corners: readonly { h: number; p: Flat }[], lo: number, hi: number): Flat[] {
  let points = [...corners]
  for (const [limit, sign] of [
    [lo, 1],
    [hi, -1],
  ] as const) {
    const kept: { h: number; p: Flat }[] = []
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length] ?? a
      const [da, db] = [sign * (a.h - limit), sign * (b.h - limit)]
      if (da >= 0) kept.push(a)
      if (da >= 0 === db >= 0) return
      const t = da / (da - db)
      const p: Flat = [a.p[0] + t * (b.p[0] - a.p[0]), a.p[1] + t * (b.p[1] - a.p[1])]
      kept.push({ h: limit, p })
    })
    points = kept
  }
  return points.map((k) => k.p)
}

/**
 * The room round a line (PLAN 22.4): the radius of the widest cylinder from `origin` along
 * `axis`, `lengthMm` long, that nothing reaches into; Infinity when nothing is beside it.
 * Exact for the triangles given. Those wholly within `coreMm` of the line do not count: the end of
 * a screw goes up into the socket that turns its nut.
 */
export function clearRadius(
  triangles: LooseTriangles,
  origin: Vec3,
  axis: Vec3,
  lengthMm: number,
  [u, v]: readonly [Vec3, Vec3],
  coreMm = 0
): number {
  // Just past the ends: what the tool's end stands on is not in its way.
  const [lo, hi] = [0.05, lengthMm]
  let clear = Infinity
  for (let i = 0; i + 8 < triangles.length; i += 9) {
    const corners = [0, 3, 6].map((k) => {
      const at = (n: number) => triangles[i + k + n] ?? 0
      const d = sub([at(0), at(1), at(2)], origin)
      return { h: dot(d, axis), p: flat(d, u, v) }
    })
    if (corners.every((c) => c.h <= lo) || corners.every((c) => c.h >= hi)) continue
    if (coreMm > 0 && corners.every((c) => Math.hypot(...c.p) <= coreMm)) continue
    const part = sliced(corners, lo, hi)
    if (part.length > 0) clear = Math.min(clear, toPolygon(part))
    if (clear === 0) return 0
  }
  return clear
}

/** How far from the line the triangles reach: the width of a screw's head. */
export function widestRadius(
  triangles: LooseTriangles,
  origin: Vec3,
  [u, v]: readonly [Vec3, Vec3]
): number {
  let widest = 0
  for (let i = 0; i + 2 < triangles.length; i += 3) {
    const at = (n: number) => triangles[i + n] ?? 0
    widest = Math.max(widest, Math.hypot(...flat(sub([at(0), at(1), at(2)], origin), u, v)))
  }
  return widest
}
