import type { Vec3 } from "@/core/schema"
import { radToDeg } from "@/core/units"

/** A point on the ground plane: world x and z, mm. */
export type GroundPoint = [x: number, z: number]

/** How an assembly stands on the ground plane y = 0 (PLAN 18.7). */
export interface Support {
  /** Convex hull of the contact points; fewer than three when it stands on a line or point. */
  hull: GroundPoint[]
  /** The centre of gravity projected onto the ground. */
  cog: GroundPoint
  /** Distance from that point to the nearest hull edge, mm; negative outside the hull. */
  marginMm: number
  /** Tilt that puts the CoG over that edge, degrees; negative when it is already past it. */
  tipAngleDeg: number
}

/** > 0 when o→a→b turns left (x to the right, z up). */
const turn = (o: GroundPoint, a: GroundPoint, b: GroundPoint) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

/** Convex hull by Andrew's monotone chain, counter-clockwise in (x, z), no collinear points. */
export function convexHull2(points: readonly GroundPoint[]): GroundPoint[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const chain = (ps: readonly GroundPoint[]) => {
    const out: GroundPoint[] = []
    for (const p of ps) {
      for (;;) {
        const [o, a] = out.slice(-2)
        if (!o || !a || turn(o, a, p) > 0) break
        out.pop()
      }
      const last = out.at(-1)
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
    }
    return out
  }
  const lower = chain(sorted)
  const upper = chain(sorted.reverse())
  // Each chain ends where the other starts.
  return lower.length < 2 ? lower : [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

function segmentDistance(p: GroundPoint, a: GroundPoint, b: GroundPoint): number {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]]
  const l2 = dx * dx + dz * dz
  const t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0
  const s = Math.min(Math.max(t, 0), 1)
  return Math.hypot(p[0] - a[0] - s * dx, p[1] - a[1] - s * dz)
}

/** The support of a body with these ground contacts, or null when nothing touches. */
export function supportOf(contacts: readonly GroundPoint[], cogMm: Vec3): Support | null {
  const hull = convexHull2(contacts)
  if (hull.length === 0) return null
  const cog: GroundPoint = [cogMm[0], cogMm[2]]
  let nearest = Infinity
  let inside = hull.length >= 3 // a line or a point has no inside
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length] ?? a
    nearest = Math.min(nearest, segmentDistance(cog, a, b))
    if (turn(a, b, cog) < 0) inside = false
  })
  const marginMm = nearest === 0 ? 0 : inside ? nearest : -nearest
  return { hull, cog, marginMm, tipAngleDeg: radToDeg(Math.atan2(marginMm, Math.max(cogMm[1], 0))) }
}
