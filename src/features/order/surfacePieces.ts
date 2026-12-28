import { Vector3, type Matrix4 } from "three"
import type { Solid } from "@/features/motion/solid"

/** A part's mesh where it stands. */
export interface PlacedSolid {
  solid: Solid
  world: Matrix4
}

/** Pieces a mesh's surface is cut into, about: each gives a ray. */
const PIECES = 1500
/** Triangles looked at: of a finer mesh, every so many. */
const MAX_TRIANGLES = 6000
/** Touching faces and fits closer than this are not in the way, mm. */
export const PLAY = 0.1

export interface Piece {
  at: Vector3
  normal: Vector3
  area: number
}

/** Points on a mesh's surface, a little inside it, in world coordinates. */
export function pieces({ solid, world }: PlacedSolid): Piece[] {
  const { geometry } = solid
  const index = geometry.getIndex()
  const position = geometry.getAttribute("position")
  const count = Math.floor((index?.count ?? position.count) / 3)
  const stride = Math.ceil(count / MAX_TRIANGLES)
  const corner = (i: number) =>
    new Vector3().fromBufferAttribute(position, index?.getX(i) ?? i).applyMatrix4(world)
  const faces: { c: [Vector3, Vector3, Vector3]; normal: Vector3; area: number }[] = []
  for (let t = 0; t < count; t += stride) {
    const c: [Vector3, Vector3, Vector3] = [corner(3 * t), corner(3 * t + 1), corner(3 * t + 2)]
    const normal = c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0]))
    const area = normal.length() / 2
    if (area > 0) faces.push({ c, normal: normal.normalize(), area })
  }
  const total = faces.reduce((s, f) => s + f.area, 0)
  const out: Piece[] = []
  for (const { c, normal, area } of faces) {
    // An even grid of smaller triangles, their middles pulled in off the surface.
    const n = Math.min(Math.max(Math.ceil(Math.sqrt((area / total) * PIECES)), 1), 40)
    const [a, u, v] = [c[0], c[1].clone().sub(c[0]), c[2].clone().sub(c[0])]
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++)
        for (const [di, dj] of [
          [1 / 3, 1 / 3],
          ...(j < n - i - 1 ? [[2 / 3, 2 / 3] as const] : []),
        ] as const) {
          const at = a
            .clone()
            .addScaledVector(u, (i + di) / n)
            .addScaledVector(v, (j + dj) / n)
            .addScaledVector(normal, -PLAY)
          out.push({ at, normal, area: (area * stride) / (n * n) })
        }
  }
  return out
}
