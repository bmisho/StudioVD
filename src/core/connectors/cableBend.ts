import { standard } from "@/core/generators/common"
import { cross, length, sub } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import type { Cable } from "./cableMesh"

/** Smallest bend, as multiples of one wire's outside diameter (PLAN 20.5). */
export const MIN_BEND_DIAMETERS = { wire: 2, bundle: 3 } as const

export const BEND_SOURCE = {
  what: "Minimum bend radius: 2 × diameter for one insulated wire, 3 × for a pair",
  source: standard(
    "NASA Workmanship Standards, Book 12, section 12.01 (individual insulated conductor: 2 × OD at least, 3 × OD best; a harness of 10 AWG or smaller: 3 × OD at least)",
    "medium"
  ),
}

/** The outside diameter of what is bent: one wire, or a pair side by side. */
export const cableOverallMm = (c: Pick<Cable, "outerMm" | "conductors">): number =>
  c.outerMm * c.conductors

/** The least radius inside a bend, mm, and whether the user set it. */
export function bendLimit(c: Cable): { mm: number; own: boolean } {
  if (c.minBendMm !== undefined) return { mm: c.minBendMm, own: true }
  const k = c.conductors === 1 ? MIN_BEND_DIAMETERS.wire : MIN_BEND_DIAMETERS.bundle
  return { mm: k * cableOverallMm(c), own: false }
}

export interface Bend {
  /** Radius on the inside of the bend, mm (0: folded over itself). */
  insideMm: number
  at: Vec3
}

/** The radius of the circle through three points; Infinity when they are in line. */
function circumradius(a: Vec3, b: Vec3, c: Vec3): number {
  const [ab, bc, ca] = [sub(b, a), sub(c, b), sub(a, c)]
  const twiceArea = length(cross(ab, bc))
  const [x, y, z] = [length(ab), length(bc), length(ca)]
  if (x < 1e-9 || y < 1e-9) return Infinity
  if (z < 1e-9) return 0 // there and back
  if (twiceArea < 1e-12 * x * y)
    return ab[0] * bc[0] + ab[1] * bc[1] + ab[2] * bc[2] < 0 ? 0 : Infinity
  return (x * y * z) / (2 * twiceArea)
}

/**
 * The tightest bend of a centreline: at each point, the circle through it and the points one
 * wire's thickness (or one segment, when longer) along either way, so neither the polyline's
 * corners nor a wobble shorter than the wire is thick count as bends.
 */
export function tightestBend(points: readonly Vec3[], overallMm: number): Bend | null {
  const run = [0]
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    run.push((run[i - 1] ?? 0) + (a && b ? length(sub(b, a)) : 0))
  }
  const total = run.at(-1) ?? 0
  /** The point at arc length `s`, looked for from index `i` on (or back). */
  const pointAt = (s: number, i: number): Vec3 | undefined => {
    let k = i
    while (k > 0 && (run[k] ?? 0) > s) k--
    while (k < points.length - 2 && (run[k + 1] ?? 0) < s) k++
    const [a, b] = [points[k], points[k + 1]]
    if (!a || !b) return a
    const seg = (run[k + 1] ?? 0) - (run[k] ?? 0)
    const u = seg > 0 ? (s - (run[k] ?? 0)) / seg : 0
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
  }
  let best: Bend | null = null
  for (let i = 1; i < points.length - 1; i++) {
    const [here, s] = [points[i], run[i] ?? 0]
    const w = Math.max(overallMm, s - (run[i - 1] ?? 0), (run[i + 1] ?? 0) - s)
    if (!here || s - w < -1e-9 || s + w > total + 1e-9) continue
    const [a, b] = [pointAt(Math.max(0, s - w), i), pointAt(Math.min(total, s + w), i)]
    if (!a || !b) continue
    const insideMm = Math.max(0, circumradius(a, here, b) - overallMm / 2)
    if (Number.isFinite(insideMm) && (!best || insideMm < best.insideMm))
      best = { insideMm, at: here }
  }
  return best
}
