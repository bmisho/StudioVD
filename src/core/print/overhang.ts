import { cross, dot, sub } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import { degToRad } from "@/core/units"

export interface Triangles {
  positions: ArrayLike<number>
  indices: ArrayLike<number>
}

/** The six ways to stand a part on the bed, by the part's own axis that points up. */
export const BUILD_UPS = ["x+", "x-", "y+", "y-", "z+", "z-"] as const
export type BuildUp = (typeof BUILD_UPS)[number]

export const UP_VECTORS: Readonly<Record<BuildUp, Vec3>> = {
  "x+": [1, 0, 0],
  "x-": [-1, 0, 0],
  "y+": [0, 1, 0],
  "y-": [0, -1, 0],
  "z+": [0, 0, 1],
  "z-": [0, 0, -1],
}

/** Faces this near the lowest point lie on the bed, mm. */
const ON_BED = 0.05
/** A face drawn at the limit itself is fine, whatever its rounding, degrees. */
const AT_LIMIT = 0.5

export interface Overhangs {
  /** Triangles that need support, by index. */
  triangles: number[]
  areaMm2: number
  /** Area lying on the bed. */
  bedMm2: number
  heightMm: number
}

export const corner = (m: Triangles, i: number): Vec3 => {
  const v = 3 * (m.indices[i] ?? 0)
  return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0]
}

/**
 * The faces that would hang in the air: those facing down at less than `belowDeg` from the
 * bed's plane that do not lie on the bed. Short bridges count too, though many printers make them.
 */
export function overhangsOf(m: Triangles, up: Vec3, belowDeg: number): Overhangs {
  const n = Math.floor(m.indices.length / 3)
  let [low, high] = [Infinity, -Infinity]
  for (let i = 0; i < 3 * n; i++) {
    const h = dot(corner(m, i), up)
    low = Math.min(low, h)
    high = Math.max(high, h)
  }
  const steepest = Math.cos(degToRad(Math.max(belowDeg - AT_LIMIT, 0)))
  const out: Overhangs = { triangles: [], areaMm2: 0, bedMm2: 0, heightMm: n ? high - low : 0 }
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [corner(m, 3 * t), corner(m, 3 * t + 1), corner(m, 3 * t + 2)]
    const w = cross(sub(b, a), sub(c, a))
    const twice = Math.hypot(...w)
    if (twice === 0 || -dot(w, up) <= steepest * twice) continue
    if (Math.max(dot(a, up), dot(b, up), dot(c, up)) <= low + ON_BED) {
      out.bedMm2 += twice / 2
      continue
    }
    out.triangles.push(t)
    out.areaMm2 += twice / 2
  }
  return out
}

/**
 * The way up that needs least support; among those within 1 % of the part's largest support
 * area of the best, the one with most of itself on the bed, then the lowest.
 */
export function bestUp(m: Triangles, belowDeg: number): BuildUp {
  const all = BUILD_UPS.map((up) => ({ up, o: overhangsOf(m, UP_VECTORS[up], belowDeg) }))
  const areas = all.map(({ o }) => o.areaMm2)
  const enough = Math.min(...areas) + 0.01 * Math.max(...areas) + 1e-6
  const [best] = all
    .filter(({ o }) => o.areaMm2 <= enough)
    .sort((a, b) =>
      Math.abs(b.o.bedMm2 - a.o.bedMm2) > 1e-3
        ? b.o.bedMm2 - a.o.bedMm2
        : a.o.heightMm - b.o.heightMm
    )
  return best?.up ?? "y+"
}
