import { cross, dot } from "@/core/math/vec3"
import { convexHull2, type GroundPoint } from "@/core/physics/supportPolygon"
import type { Vec3 } from "@/core/schema"
import { degToRad } from "@/core/units"
import { corner, type Triangles } from "./overhang"

/** A printer's build volume, mm. */
export interface PrinterSize {
  widthMm: number
  depthMm: number
  heightMm: number
}

export interface BedFit {
  fits: boolean
  /** Its room on the bed and its height, at that turn. */
  sizeMm: [width: number, depth: number, height: number]
  /** How far it is turned on the bed, degrees. */
  turnedDeg: number
}

/** Whether a part stands in the printer with `up` up, turned on the bed only if it has to be. */
export function bedFit(m: Triangles, up: Vec3, printer: PrinterSize): BedFit {
  const u: Vec3 = Math.abs(up[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  const v = cross(up, u)
  let [low, high] = [Infinity, -Infinity]
  const points: GroundPoint[] = []
  for (let i = 0; i < m.indices.length; i++) {
    const p = corner(m, i)
    points.push([dot(p, u), dot(p, v)])
    low = Math.min(low, dot(p, up))
    high = Math.max(high, dot(p, up))
  }
  const hull = convexHull2(points)
  const height = points.length ? high - low : 0
  const at = (deg: number): [number, number] => {
    const [c, s] = [Math.cos(degToRad(deg)), Math.sin(degToRad(deg))]
    const xs = hull.map(([x, y]) => c * x - s * y)
    const ys = hull.map(([x, y]) => s * x + c * y)
    return hull.length
      ? [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
      : [0, 0]
  }
  const over = ([w, d]: [number, number]) =>
    Math.max(w - printer.widthMm, d - printer.depthMm) - 1e-6
  // Square to the bed first, then every half degree.
  const turns = [0, 90, ...Array.from({ length: 359 }, (_, i) => (i + 1) / 2)]
  const turned = turns.find((deg) => over(at(deg)) <= 0)
  const [w, d] = at(turned ?? 0)
  return {
    fits: turned !== undefined && height <= printer.heightMm + 1e-6,
    sizeMm: [w, d, height],
    turnedDeg: turned ?? 0,
  }
}
