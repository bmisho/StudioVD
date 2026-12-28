import { compose, IDENTITY_RIGID, type Rigid } from "@/core/math/rigid"
import type { MateId, PartId } from "@/core/schema"
import { GROUND, linkageOf, linkMotion, measured } from "./linkage"
import { loopSolver } from "./loopSolver"
import type { PhysicsModel } from "./modelTypes"

/** Why a joint cannot be swept. */
export type SweepRefusal =
  | "notAJoint" // fixed, spherical, suppressed, hidden parts, or both ends on one body
  | "grounded" // both ends stand on the ground: nothing moves
  | "coupledLoop" // a joint a gear, belt or screw moves closes a loop with others it moves
  | "locked" // its loop leaves it no way to move
  | "loose" // its loop has more ways to move than this joint decides

export interface JointSweep {
  mateId: MateId
  type: "revolute" | "prismatic"
  /** The mate's coordinate at the design pose (rad, or mm). */
  zero: number
  limits: { min: number; max: number } | null
  /** The joints a coupling moves with it. */
  coupled: MateId[]
  /** The joints that have to follow because they share a loop with it (PLAN 21.1). */
  following: MateId[]
  /** Bodies that move at all, by id. */
  moving: ReadonlySet<PartId>
  /** `q`, or as far towards it as a linkage goes from the design pose. */
  reach: (q: number) => number
  /** Each moving body's world motion from the design pose with the joint at coordinate `q`. */
  motion: (q: number) => Map<PartId, Rigid>
  /** Other joints that `q` takes past their own limits. */
  overLimits: (q: number) => MateId[]
}

/** How far each driven joint moves per unit of `mateId`, through the couplings. */
function gearing(model: PhysicsModel, mateId: MateId): Map<MateId, number> {
  const per = new Map<MateId, number>([[mateId, 1]])
  const queue = [mateId]
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i] ?? mateId
    const rate = per.get(from) ?? 1
    for (const c of model.couplings) {
      const [to, next] =
        c.mateA === from
          ? [c.mateB, rate * c.ratio]
          : c.mateB === from && c.ratio !== 0
            ? [c.mateA, rate / c.ratio]
            : [null, 0]
      if (to === null || per.has(to)) continue
      per.set(to, next)
      queue.push(to)
    }
  }
  return per
}

/**
 * A joint taken through its travel (PLAN 20.1, 21.1), by kinematics from the design pose: the
 * joint and those coupled to it are set, joints that share a loop with them are solved for, every
 * other joint stays as it is, and what is mated to a moving body goes with it. Bodies on the
 * ground stay; a mechanism that floats stands on the body of the mate's anchor A.
 */
export function jointSweep(
  model: PhysicsModel,
  mateId: MateId
): { ok: true; sweep: JointSweep } | { ok: false; reason: SweepRefusal } {
  const joint = model.joints.find((j) => j.mateId === mateId)
  if (!joint || joint.type === "spherical") return { ok: false, reason: "notAJoint" }
  const { type } = joint
  const rates = gearing(model, mateId)
  const coupledIds = model.couplings.flatMap((c) => [c.mateA, c.mateB])
  const linkage = linkageOf(model, [...rates.keys(), ...coupledIds], joint.bodyA)
  const { links, closing, node } = linkage
  if (node(joint.bodyA) === node(joint.bodyB)) return { ok: false, reason: "grounded" }
  const inTree = new Set(links.map((l) => l.joint.mateId))
  if ([...rates.keys()].some((id) => model.joints.some((j) => j.mateId === id) && !inTree.has(id)))
    return { ok: false, reason: "coupledLoop" }

  const found = loopSolver(model, linkage, rates, type === "revolute")
  if (!found.ok) return { ok: false, reason: found.reason }
  const { solver } = found

  const motion = (q: number) => {
    const x = solver.at(q - joint.zero)
    const out = new Map<string, Rigid>()
    for (const l of links) {
      const carried = out.get(l.parent)
      const own = x.get(l.joint.mateId)
      if (own) out.set(l.child, compose(carried ?? IDENTITY_RIGID, linkMotion(l, own)))
      else if (carried) out.set(l.child, carried)
    }
    return out as Map<PartId, Rigid>
  }
  const watched = [...links.map((l) => l.joint), ...closing].filter(
    (j) => j.limits && j !== joint && (rates.has(j.mateId) || solver.follows.has(j.mateId))
  )
  const moving = new Set<string>()
  for (const l of links)
    if (moving.has(l.parent) || rates.has(l.joint.mateId) || solver.follows.has(l.joint.mateId))
      moving.add(l.child)
  moving.delete(GROUND)
  return {
    ok: true,
    sweep: {
      mateId,
      type,
      zero: joint.zero,
      limits: joint.limits ? { ...joint.limits } : null,
      coupled: [...rates.keys()].filter((id) => id !== mateId),
      following: [...solver.follows],
      moving: moving as Set<PartId>,
      reach: (q) => joint.zero + solver.reach(q - joint.zero),
      motion,
      overLimits: (q) => {
        if (watched.length === 0) return []
        const x = solver.at(q - joint.zero)
        const bodies = motion(q)
        const of = (id: PartId) => bodies.get(id) ?? IDENTITY_RIGID
        return watched.flatMap((j) => {
          const own = x.get(j.mateId)?.[0]
          const at = own === undefined ? measured(j, of(j.bodyA), of(j.bodyB)) : j.zero + own
          const slack = 1e-6 * Math.max(1, Math.abs(at))
          return j.limits && (at < j.limits.min - slack || at > j.limits.max + slack)
            ? [j.mateId]
            : []
        })
      },
    },
  }
}

/** Most positions a sweep looks at. */
export const MAX_SWEEP_STEPS = 361

/** Positions from `from` to `to` at most `step` apart, both ends and `through` included. */
export function sweepPositions(from: number, to: number, step: number, through: number): number[] {
  const [lo, hi] = [Math.min(from, to, through), Math.max(from, to, through)]
  const fine = Math.max(Math.abs(step), (hi - lo) / (MAX_SWEEP_STEPS - 3), 1e-9)
  const side = (a: number, b: number) => {
    const n = Math.ceil((b - a) / fine - 1e-9)
    return Array.from({ length: Math.max(n, 0) }, (_, i) => a + ((b - a) * i) / n)
  }
  return [...side(lo, through), ...side(through, hi), hi]
}
