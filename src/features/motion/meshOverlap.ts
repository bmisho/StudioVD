import type { Matrix4 } from "three"
import { Box3, Vector3 } from "three"
import type { Vec3 } from "@/core/schema"
import { depthAt, cutSpans, surfacesMeet, type Solid } from "./solid"

export interface Overlap {
  depthMm: number
  /** The deepest point looked at, in world coordinates. */
  at: Vec3
}

/** Queries between two chances to pause. */
const SLICE = 64
/** Points per side of the grid laid in the overlap of the two boxes. */
const GRID = 5

/** A sample found deeper than any before. */
interface Best {
  depth: number
  world: Vector3
}

/**
 * How deep two parts are into each other (PLAN 20.2): the deepest of one's corners, edges and
 * faces inside the other, each measured to the nearest surface. Exact for the corner or the
 * edge that hits first; for a deep overlap it is a lower bound. Yields now and then, so a large
 * pair can be spread over frames. Null when they share no volume deeper than `toleranceMm`.
 */
export function* meshOverlap(
  a: Solid,
  aToWorld: Matrix4,
  b: Solid,
  bToWorld: Matrix4,
  toleranceMm: number
): Generator<undefined, Overlap | null> {
  const bToA = aToWorld.clone().invert().multiply(bToWorld)
  const aToB = bToA.clone().invert()
  const best: Best = { depth: 0, world: new Vector3() }
  if (!surfacesMeet(a, b, bToA)) {
    // Apart, or one wholly within the other: any one point tells.
    corner(a, b, aToB, aToWorld, best)
    corner(b, a, bToA, bToWorld, best)
  } else {
    yield* corners(a, b, aToB, aToWorld, best)
    yield* corners(b, a, bToA, bToWorld, best)
    yield* triangles(a, b, aToB, aToWorld, best, toleranceMm)
    yield* triangles(b, a, bToA, bToWorld, best, toleranceMm)
    if (best.depth <= toleranceMm) yield* grid(a, aToWorld, b, bToA, best)
  }
  if (best.depth <= toleranceMm) return null
  return { depthMm: best.depth, at: [best.world.x, best.world.y, best.world.z] }
}

function look(into: Solid, p: Vector3, toWorld: () => Vector3, best: Best): void {
  const depth = depthAt(into, p)
  if (depth <= best.depth) return
  best.depth = depth
  best.world.copy(toWorld())
}

function corner(from: Solid, into: Solid, toInto: Matrix4, toWorld: Matrix4, best: Best) {
  const local = new Vector3().fromBufferAttribute(from.geometry.getAttribute("position"), 0)
  look(into, local.clone().applyMatrix4(toInto), () => local.clone().applyMatrix4(toWorld), best)
}

/** Every corner of `from` that lies in `into`'s box. */
function* corners(from: Solid, into: Solid, toInto: Matrix4, toWorld: Matrix4, best: Best) {
  const position = from.geometry.getAttribute("position")
  const p = new Vector3()
  const world = new Vector3()
  let asked = 0
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(toInto)
    if (!into.box.containsPoint(p)) continue
    look(into, p, () => world.fromBufferAttribute(position, i).applyMatrix4(toWorld), best)
    if (++asked % SLICE === 0) yield
  }
}

/**
 * Edges and face centres: two bars that cross have no corner in each other, and blocks of one
 * width have theirs on each other's faces. An edge shorter than twice the depth found, or a
 * triangle no larger, cannot reach deeper and is passed over.
 */
function* triangles(
  from: Solid,
  into: Solid,
  toInto: Matrix4,
  toWorld: Matrix4,
  best: Best,
  toleranceMm: number
) {
  const position = from.geometry.getAttribute("position")
  const index = from.geometry.getIndex()
  const count = (index?.count ?? position.count) / 3
  const v = [new Vector3(), new Vector3(), new Vector3()] as const
  const p = new Vector3()
  const box = new Box3()
  const back = toInto.clone().invert().premultiply(toWorld)
  const inWorld = () => p.clone().applyMatrix4(back)
  let asked = 0
  for (let t = 0; t < count; t++) {
    box.makeEmpty()
    for (const [k, corner] of v.entries()) {
      corner.fromBufferAttribute(position, index?.getX(3 * t + k) ?? 3 * t + k)
      box.expandByPoint(corner.applyMatrix4(toInto))
    }
    if (!box.intersectsBox(into.box)) {
      if (t % 4096 === 4095) yield
      continue
    }
    const [a, b, c] = v
    const reach = Math.max(best.depth, toleranceMm)
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      if (from.distanceTo(to) / 2 <= reach) continue
      for (const [s, e] of cutSpans(into, from, to))
        look(into, p.lerpVectors(from, to, (s + e) / 2), inWorld, best)
    }
    const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
    if (longest / 2 > reach) {
      p.copy(a).add(b).add(c).divideScalar(3)
      look(into, p, inWorld, best)
    }
    if (++asked % (SLICE / 4) === 0) yield
  }
}

/** Points through the shared box, for overlaps whose every corner and edge lies on a surface. */
function* grid(a: Solid, aToWorld: Matrix4, b: Solid, bToA: Matrix4, best: Best) {
  const shared = b.box.clone().applyMatrix4(bToA).intersect(a.box)
  if (shared.isEmpty()) return
  const aToB = bToA.clone().invert()
  const size = shared.getSize(new Vector3())
  const p = new Vector3()
  for (let i = 0; i < GRID ** 3; i++) {
    const at = [i % GRID, Math.floor(i / GRID) % GRID, Math.floor(i / GRID ** 2)] as const
    p.set(...at)
      .addScalar(0.5)
      .divideScalar(GRID)
      .multiply(size)
      .add(shared.min)
    const depth = Math.min(depthAt(a, p), depthAt(b, p.clone().applyMatrix4(aToB)))
    if (depth > best.depth) {
      best.depth = depth
      best.world.copy(p).applyMatrix4(aToWorld)
    }
    if (i % SLICE === SLICE - 1) yield
  }
}
