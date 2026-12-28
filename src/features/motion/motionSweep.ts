import type { Matrix4 } from "three"
import type { Rigid } from "@/core/math/rigid"
import { sweepPositions } from "@/core/physics/jointSweep"
import type { Clash, MotionResult, MotionSample } from "@/core/physics/motionResult"
import type { PartId } from "@/core/schema"
import { cablesAt } from "./cableSamples"
import { meshOverlap } from "./meshOverlap"
import { matrixOf, posesAt } from "./motionPoses"
import type { MotionInput } from "./motionTypes"
import type { Solid } from "./solid"

/** Halvings between the last free position and the first that collides: 1/64 of a step. */
const REFINE = 6

/** A linkage stopping by less than this short of the range is rounding, rad or mm. */
const END = 1e-6

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
const sameMotion = (a: Rigid | undefined, b: Rigid | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.t.every((v, i) => Math.abs(v - (b.t[i] ?? 0)) < 1e-9) &&
    a.q.every((v, i) => Math.abs(v - (b.q[i] ?? 0)) < 1e-12))

/** A part to check, where it stands at the design pose. */
interface Placed {
  id: PartId
  body: PartId
  solid: Solid
  world: Matrix4
}

/**
 * A joint taken through its range (PLAN 20.2, 20.7): at each position every pair of parts that
 * moved against each other is checked mesh against mesh, and every cable that hangs on a moving
 * part or runs past one is laid again. A joint's own two parts are checked too, whatever its
 * contacts setting (that is for test mode, whose shapes are coarser), unless they are modelled in
 * each other; parts that collide with nothing are left out. Yields its progress (0 to 1) often enough to be spread over frames.
 */
export function* motionCheck(input: MotionInput): Generator<number, MotionResult> {
  const { doc, model, sweep, toleranceMm } = input
  const placed = model.bodies.flatMap((body) =>
    body.parts.flatMap((p): Placed[] => {
      const part = doc.parts[p.partId]
      const solid = part && p.collider !== "none" ? input.solid(part) : null
      return part && solid
        ? [{ id: p.partId, body: body.id, solid, world: matrixOf(part.pose) }]
        : []
    })
  )
  const solids = new Map<string, Solid>(placed.map((p) => [p.id, p.solid]))
  /** Pairs left out: joined, and modelled in each other. */
  const fits = new Set<string>()
  let done = 0
  /** Runs a check to its end, passing on the progress wherever it pauses. */
  function* through<T>(work: Generator<undefined, T>): Generator<number, T> {
    for (let s = work.next(); ; s = work.next()) {
      if (s.done) return s.value
      yield done
    }
  }

  /** Pairs in each other at `q`; `skip` are the depths they already had. */
  function* clashesAt(q: number, before: ReadonlyMap<string, number>): Generator<number, Clash[]> {
    const poses = posesAt(doc.parts, model, sweep, q)
    const motion = sweep.motion(q)
    const now = placed.map((p) => {
      const pose = poses.get(p.id)
      const world = pose ? matrixOf(pose) : p.world
      return {
        ...p,
        world,
        box: p.solid.box.clone().applyMatrix4(world),
        motion: motion.get(p.body),
      }
    })
    const found: Clash[] = []
    for (const [i, a] of now.entries())
      for (const b of now.slice(i + 1)) {
        if (a.body === b.body || !(sweep.moving.has(a.body) || sweep.moving.has(b.body))) continue
        if (q !== sweep.zero && sameMotion(a.motion, b.motion)) continue
        if (!a.box.intersectsBox(b.box)) continue
        if (fits.has(pairKey(a.id, b.id))) continue
        const allowed = toleranceMm + (before.get(pairKey(a.id, b.id)) ?? 0)
        const overlap = yield* through(meshOverlap(a.solid, a.world, b.solid, b.world, allowed))
        if (overlap) found.push({ a: a.id, b: b.id, ...overlap })
        yield done
      }
    return found.sort((x, y) => y.depthMm - x.depthMm)
  }

  const placedClashes = yield* clashesAt(sweep.zero, new Map())
  const bodyOf = new Map(placed.map((p) => [p.id, p.body]))
  const joined = new Set(model.joints.map((j) => pairKey(j.bodyA, j.bodyB)))
  const isFit = (c: Clash) => joined.has(pairKey(bodyOf.get(c.a) ?? c.a, bodyOf.get(c.b) ?? c.b))
  const inFits = placedClashes.filter(isFit)
  for (const c of inFits) fits.add(pairKey(c.a, c.b))
  const before = {
    clashes: placedClashes.filter((c) => !isFit(c)),
    cables: yield* through(cablesAt(input, solids, sweep.zero)),
  }
  const depths = new Map(before.clashes.map((c) => [pairKey(c.a, c.b), c.depthMm]))
  const had = new Set(before.cables.map((c) => `${c.cable}|${c.issue.kind}`))
  const [from, to] = [Math.min(input.from, input.to), Math.max(input.from, input.to)]
  const [least, most] = [sweep.reach(from), sweep.reach(to)]
  const positions = sweepPositions(least, most, input.step, sweep.zero)
  const samples: MotionSample[] = []
  for (const [i, q] of positions.entries()) {
    done = i / positions.length
    yield done
    samples.push({
      q,
      clashes: q === sweep.zero ? [] : yield* clashesAt(q, depths),
      cables: (yield* through(cablesAt(input, solids, q))).filter(
        (c) => !had.has(`${c.cable}|${c.issue.kind}`)
      ),
      overLimits: sweep.overLimits(q),
    })
  }
  done = 1

  /** From the design pose one way: the last position free of clashes, refined. */
  function* reach(way: 1 | -1): Generator<number, { q: number; hits: boolean }> {
    const start = positions.indexOf(sweep.zero)
    let free = sweep.zero
    for (let i = start + way; i >= 0 && i < samples.length; i += way) {
      const s = samples[i]
      if (!s) break
      if (s.clashes.length === 0) {
        free = s.q
        continue
      }
      let hit = s.q
      for (let k = 0; k < REFINE; k++) {
        const mid = (free + hit) / 2
        if ((yield* clashesAt(mid, depths)).length > 0) hit = mid
        else free = mid
      }
      return { q: free, hits: true }
    }
    return { q: free, hits: false }
  }
  const [low, high] = [yield* reach(-1), yield* reach(1)]
  return {
    samples,
    before,
    fits: inFits,
    ends: { min: least > from + END ? least : null, max: most < to - END ? most : null },
    free: { min: low.q, max: high.q, hitsMin: low.hits, hitsMax: high.hits },
    moving: model.bodies.flatMap((b) =>
      sweep.moving.has(b.id) ? b.parts.map((p) => p.partId) : []
    ),
  }
}
