import type { Sym3 } from "@/core/math/eigen3"
import type { Vec3 } from "@/core/schema"

/** Volume, centroid and second moment of a closed mesh at unit density (PLAN 18.1). */
export interface UnitInertia {
  volumeMm3: number
  centroidMm: Vec3
  /** ∫ (x - c)(x - c)ᵀ dV about the centroid, mm⁵, as [xx, xy, xz, yy, yz, zz]. */
  secondMm5: Sym3
}

/**
 * Exact polyhedral mass properties of a closed, outward-oriented mesh by signed tetrahedra
 * from one reference vertex (the first: it keeps the sums small for a part far from its origin).
 * A tetrahedron (0, a, b, c) of signed volume v has ∫ x xᵀ dV = v/20 (aaᵀ + bbᵀ + ccᵀ + ssᵀ),
 * s = a + b + c; its centroid is s/4. Summing and moving to the centroid (parallel axis) gives
 * the solid's. An open mesh gives meaningless numbers: callers use it only when watertight.
 */
export function unitInertia(positions: ArrayLike<number>, indices: ArrayLike<number>): UnitInertia {
  const r: Vec3 = [positions[0] ?? 0, positions[1] ?? 0, positions[2] ?? 0]
  const at = (i: number): Vec3 => {
    const k = 3 * i
    return [
      (positions[k] ?? 0) - r[0],
      (positions[k + 1] ?? 0) - r[1],
      (positions[k + 2] ?? 0) - r[2],
    ]
  }
  let v = 0
  let m: Vec3 = [0, 0, 0] // first moment ∫ x dV, about r
  let c: Sym3 = [0, 0, 0, 0, 0, 0]
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = at(indices[t] ?? 0)
    const b = at(indices[t + 1] ?? 0)
    const d = at(indices[t + 2] ?? 0)
    const vt =
      (a[0] * (b[1] * d[2] - b[2] * d[1]) -
        a[1] * (b[0] * d[2] - b[2] * d[0]) +
        a[2] * (b[0] * d[1] - b[1] * d[0])) /
      6
    if (vt === 0) continue
    const s: Vec3 = [a[0] + b[0] + d[0], a[1] + b[1] + d[1], a[2] + b[2] + d[2]]
    v += vt
    m = [m[0] + (vt * s[0]) / 4, m[1] + (vt * s[1]) / 4, m[2] + (vt * s[2]) / 4]
    for (const x of [a, b, d, s]) c = plusScaled(c, outer(x), vt / 20)
  }
  if (v === 0) return { volumeMm3: 0, centroidMm: [0, 0, 0], secondMm5: [0, 0, 0, 0, 0, 0] }
  const g: Vec3 = [m[0] / v, m[1] / v, m[2] / v]
  return {
    volumeMm3: v,
    centroidMm: [g[0] + r[0], g[1] + r[1], g[2] + r[2]],
    secondMm5: plusScaled(c, outer(g), -v),
  }
}

/** x xᵀ. */
const outer = (x: Vec3): Sym3 => [
  x[0] * x[0],
  x[0] * x[1],
  x[0] * x[2],
  x[1] * x[1],
  x[1] * x[2],
  x[2] * x[2],
]

/** a + k b. */
export const plusScaled = (a: Sym3, b: Sym3, k = 1): Sym3 => [
  a[0] + k * b[0],
  a[1] + k * b[1],
  a[2] + k * b[2],
  a[3] + k * b[3],
  a[4] + k * b[4],
  a[5] + k * b[5],
]

/** Inertia tensor from a second moment: I = tr(C)·1 − C (same units, times density). */
export function inertiaFromSecond(c: Sym3, scale = 1): Sym3 {
  const tr = c[0] + c[3] + c[5]
  return [
    scale * (tr - c[0]),
    -scale * c[1],
    -scale * c[2],
    scale * (tr - c[3]),
    -scale * c[4],
    scale * (tr - c[5]),
  ]
}
