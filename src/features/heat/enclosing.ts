import { Box3, DoubleSide, Ray, Vector3, type Matrix4 } from "three"
import type { PartId } from "@/core/schema"
import type { PlacedSolid } from "@/features/order/surfacePieces"

/** Ways looked from the middle of a part, spread evenly over all directions. */
const WAYS = 300
/** A box may have this share of its walls open (holes, gaps) and still hold its air. */
const OPEN = 0.1
/** A part seen over less than this share is something in the way, not a wall. */
const WALL = 0.05
/** And a wall is no smaller than this share of the biggest: a knob on the lid is not one. */
const SMALL = 0.5

/** Even directions: a Fibonacci spiral over the sphere. */
const ways: Vector3[] = Array.from({ length: WAYS }, (_, i) => {
  const y = 1 - (2 * i + 1) / WAYS
  const r = Math.sqrt(1 - y * y)
  const turn = i * Math.PI * (3 - Math.sqrt(5))
  return new Vector3(r * Math.cos(turn), y, r * Math.sin(turn))
})

/**
 * The parts that close round a component (PLAN 23.3): whichever way one looks out from it, the last
 * thing passed is one of them. Null when it stands in the open. Looked at from three places along
 * it: a potentiometer whose shaft comes out of the box still heats the air inside.
 */
export function enclosing(
  own: readonly PlacedSolid[],
  others: ReadonlyMap<PartId, PlacedSolid>
): PartId[] | null {
  const box = new Box3()
  for (const s of own) box.union(s.solid.box.clone().applyMatrix4(s.world))
  const size = box.getSize(new Vector3()).toArray()
  const longest = size.indexOf(Math.max(...size))
  const places = [0.5, 0.25, 0.75].map((t) => {
    const p = box.getCenter(new Vector3())
    return p.setComponent(longest, box.min.getComponent(longest) + t * (size[longest] ?? 0))
  })
  const inverse = new Map<PartId, Matrix4>()
  for (const [id, s] of others) inverse.set(id, s.world.clone().invert())
  for (const place of places) {
    const walls = wallsFrom(place, others, inverse)
    if (walls) return walls
  }
  return null
}

function wallsFrom(
  from: Vector3,
  others: ReadonlyMap<PartId, PlacedSolid>,
  inverse: ReadonlyMap<PartId, Matrix4>
): PartId[] | null {
  const seen = new Map<PartId, number>()
  const ray = new Ray()
  let open = 0
  for (const way of ways) {
    let last: { id: PartId; at: number } | null = null
    for (const [id, s] of others) {
      const local = inverse.get(id)
      if (!local) continue
      ray.origin.copy(from).applyMatrix4(local)
      ray.direction.copy(way).transformDirection(local)
      if (!ray.intersectsBox(s.solid.box)) continue
      for (const h of s.solid.tree.raycast(ray, DoubleSide))
        if (!last || h.distance > last.at) last = { id, at: h.distance }
    }
    if (last) seen.set(last.id, (seen.get(last.id) ?? 0) + 1)
    else if (++open > OPEN * WAYS) return null
  }
  const sizeOf = (id: PartId) => {
    const s = others.get(id)
    return s ? s.solid.box.min.distanceTo(s.solid.box.max) : 0
  }
  const walls = [...seen].filter(([, n]) => n >= WALL * WAYS).map(([id]) => id)
  const biggest = Math.max(0, ...walls.map(sizeOf))
  return walls.filter((id) => sizeOf(id) >= SMALL * biggest)
}
