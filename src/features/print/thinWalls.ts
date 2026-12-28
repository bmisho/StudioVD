import { DoubleSide, Ray, Triangle, Vector3 } from "three"
import type { Solid } from "@/features/motion/solid"

export interface ThinWalls {
  /** The thinnest wall under the limit, mm; null when there is none. */
  thinnestMm: number | null
  areaMm2: number
  /** The thin places as loose triangles, 9 numbers each, in part coordinates. */
  positions: Float32Array
}

/** Pieces a surface is cut into, about: each gives one ray. */
const PIECES = 20_000
/** Rays between two pauses. */
const PAUSE = 200
/** Rays start this far inside, mm: the face itself is not its own far side. */
const START = 1e-4
/** Past this angle the two faces are a wedge that thins to an edge, not a wall. */
const FACING = Math.cos(Math.PI / 6)

/**
 * Where a part is thinner than `limitMm` (PLAN 21.4): from the middle of each small piece of its
 * surface, straight in to the far side. Edges where two faces run together are not walls.
 */
export function* thinWalls(s: Solid, limitMm: number): Generator<number, ThinWalls> {
  const index = s.geometry.getIndex()
  const position = s.geometry.getAttribute("position")
  const count = Math.floor((index?.count ?? position.count) / 3)
  const vertex = (i: number) =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i)
  const tri = new Triangle()
  let total = 0
  for (let t = 0; t < count; t++) {
    tri.set(vertex(3 * t), vertex(3 * t + 1), vertex(3 * t + 2))
    total += tri.getArea()
  }
  const edge = Math.max(2 * Math.sqrt(total / PIECES), 0.25)
  const out: number[] = []
  let [thinnest, area, rays] = [Infinity, 0, 0]
  const ray = new Ray()
  const middle = new Vector3()

  for (let t = 0; t < count; t++) {
    const [a, b, c] = [vertex(3 * t), vertex(3 * t + 1), vertex(3 * t + 2)]
    tri.set(a, b, c)
    if (tri.getArea() === 0) continue
    tri.getNormal(ray.direction).negate()
    const pieces: [Vector3, Vector3, Vector3][] = [[a, b, c]]
    for (let piece = pieces.pop(); piece; piece = pieces.pop()) {
      const [p, q, r] = piece
      const sides = [p.distanceTo(q), q.distanceTo(r), r.distanceTo(p)] as const
      const longest = Math.max(...sides)
      if (longest > edge) {
        // Halved across its longest side.
        const [x, y, z] =
          longest === sides[0] ? [p, q, r] : longest === sides[1] ? [q, r, p] : [r, p, q]
        const m = x.clone().add(y).multiplyScalar(0.5)
        pieces.push([x, m, z], [m, y, z])
        continue
      }
      middle.copy(p).add(q).add(r).divideScalar(3)
      ray.origin.copy(middle).addScaledVector(ray.direction, START)
      const hit = s.tree.raycastFirst(ray, DoubleSide, 0, limitMm)
      const wall = hit ? hit.distance + START : Infinity
      if (hit?.face && hit.face.normal.dot(ray.direction) > FACING && wall < limitMm - 1e-3) {
        thinnest = Math.min(thinnest, wall)
        area += tri.set(p, q, r).getArea()
        out.push(...p.toArray(), ...q.toArray(), ...r.toArray())
      }
      if (++rays % PAUSE === 0) yield t / count
    }
  }
  return {
    thinnestMm: thinnest === Infinity ? null : thinnest,
    areaMm2: area,
    positions: Float32Array.from(out),
  }
}
