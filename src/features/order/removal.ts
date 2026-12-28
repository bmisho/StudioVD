import type { Matrix4 } from "three"
import { Box3, DoubleSide, Ray, Vector3 } from "three"
import type { AssemblyUnit } from "@/core/assembly/order/units"
import { inWay } from "@/core/assembly/order/explode"
import type { PlanQueries } from "@/core/assembly/order/plan"
import type { Bounds } from "@/core/geometry/meshData"
import { dot } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import { meshOverlap } from "@/features/motion/meshOverlap"
import { pieces, PLAY, type Piece, type PlacedSolid } from "./surfacePieces"

/** Faces steeper than this along the move are slid past, not met (sine of ~3°). */
const MET = 0.05
/** Less than this seen along the move is a corner grazed, mm². */
const GRAZE = 0.05

/** Distances along a move, mm. */
type Range = readonly [near: number, far: number]

const boundsOf = ({ min, max }: Pick<Box3, "min" | "max">): Bounds => ({
  min: min.toArray(),
  max: max.toArray(),
})

/**
 * Whether one unit can move along another in a straight line (PLAN 22.2): from points all over
 * each one's leading faces, does the way run into the other. A way that only slides along a face
 * is free. Units modelled in each other (a shaft through a panel drawn without its hole) cannot
 * say so: of the two ways along the line of their mate, the one with less in the way is free.
 */
export function removalQueries(solidsOf: ReadonlyMap<string, readonly PlacedSolid[]>) {
  const cut = new Map<PlacedSolid, Piece[]>()
  const piecesOf = (s: PlacedSolid) => {
    const had = cut.get(s) ?? pieces(s)
    cut.set(s, had)
    return had
  }
  const inverse = new Map<PlacedSolid, Matrix4>()
  const toLocal = (s: PlacedSolid) => {
    const had = inverse.get(s) ?? s.world.clone().invert()
    inverse.set(s, had)
    return had
  }
  const worldBoxes = new Map<PlacedSolid, Box3>()
  const boxOf = (s: PlacedSolid) => {
    const had = worldBoxes.get(s) ?? s.solid.box.clone().applyMatrix4(s.world)
    worldBoxes.set(s, had)
    return had
  }
  const ray = new Ray()

  /** Area of `a`, moved by `from`, that runs into `b` along `d` between two distances. */
  const met = (
    a: PlacedSolid,
    b: PlacedSolid,
    d: Vector3,
    from: Vector3,
    [near, far]: Range,
    enough: number
  ): number => {
    const [was, there] = [boxOf(a), boxOf(b)]
    const now = { min: was.min.clone().add(from), max: was.max.clone().add(from) }
    if (!inWay(boundsOf(now), boundsOf(there), d.toArray(), near, far)) return 0
    const local = toLocal(b)
    let area = 0
    ray.direction.copy(d).transformDirection(local)
    for (const p of piecesOf(a)) {
      const facing = p.normal.dot(d)
      if (facing <= MET) continue
      ray.origin.copy(p.at).add(from).applyMatrix4(local)
      if (!ray.intersectsBox(b.solid.box)) continue
      const hits = b.solid.tree.raycast(ray, DoubleSide, near, far)
      if (hits.some((h) => h.face && h.face.normal.dot(ray.direction) < -MET))
        area += p.area * facing
      if (area > enough) return area
    }
    return area
  }

  const areas = new Map<string, number>()
  const areaMet = (
    a: AssemblyUnit,
    b: AssemblyUnit,
    out: Vec3,
    range: Range,
    from: Vec3 = [0, 0, 0],
    /** Stop counting past this: whether anything is met takes far fewer rays than how much. */
    enough = GRAZE
  ): number => {
    const key = [a.id, b.id, out, range, from, enough].join("|")
    const had = areas.get(key)
    if (had !== undefined) return had
    const d = new Vector3(...out)
    const back = d.clone().negate()
    const shift = new Vector3(...from)
    const unshift = shift.clone().negate()
    let area = 0
    for (const s of solidsOf.get(a.id) ?? [])
      for (const o of solidsOf.get(b.id) ?? [])
        if (area <= enough)
          area += met(s, o, d, shift, range, enough) + met(o, s, back, unshift, range, enough)
    areas.set(key, area)
    return area
  }

  /** How deep a unit is along a direction. */
  const depthOf = (a: AssemblyUnit, out: Vec3): number => {
    const box = new Box3()
    for (const s of solidsOf.get(a.id) ?? []) box.union(boxOf(s))
    const size = box.getSize(new Vector3()).toArray()
    return size.reduce((s, v, k) => s + v * Math.abs(out[k] ?? 0), 0)
  }

  const fits = new Map<string, boolean>()
  /** Whether two units are modelled in each other as they stand. */
  const inEachOther = (a: AssemblyUnit, b: AssemblyUnit): boolean => {
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`
    const had = fits.get(key)
    if (had !== undefined) return had
    const found = (solidsOf.get(a.id) ?? []).some((s) =>
      (solidsOf.get(b.id) ?? []).some((o) => {
        if (!boxOf(s).intersectsBox(boxOf(o))) return false
        const work = meshOverlap(s.solid, s.world, o.solid, o.world, PLAY)
        for (;;) {
          const step = work.next()
          if (step.done) return step.value !== null
        }
      })
    )
    fits.set(key, found)
    return found
  }

  const blocks: PlanQueries["blocks"] = (a, b, { out, mm }, from) => {
    if (from) return areaMet(a, b, out, [0, mm], from) > GRAZE
    const lines = a.joined.filter((j) => j.to === b.id)
    const across = lines.length > 0 && !lines.some((j) => Math.abs(dot(j.axis, out)) > 0.999)
    // Out sideways through a panel without its hole, nothing would be met.
    if (areaMet(a, b, out, [0, mm]) <= GRAZE) return across && inEachOther(a, b)
    if (across || !inEachOther(a, b)) return true
    // As far as the unit is deep is the fit; what is beyond is in the way.
    const depth = Math.min(depthOf(a, out), mm)
    const back: Vec3 = [-out[0], -out[1], -out[2]]
    const all = (way: Vec3) => areaMet(a, b, way, [0, depth], undefined, Infinity)
    if (all(out) > all(back)) return true
    return mm > depth && areaMet(a, b, out, [depth, mm]) > GRAZE
  }
  /** Pairs found to be modelled in each other, as unit ids. */
  const pairs = () => [...fits].flatMap(([key, on]) => (on ? [key.split("|")] : []))
  return { blocks, pairs }
}
