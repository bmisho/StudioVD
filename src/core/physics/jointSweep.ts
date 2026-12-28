import { compose, IDENTITY_RIGID, type Rigid } from "@/core/math/rigid"
import { rotate, scale, sub } from "@/core/math/vec3"
import type { MateId, PartId, Vec3 } from "@/core/schema"
import type { PhysicsJointModel, PhysicsModel } from "./modelTypes"

/** Why a joint cannot be swept. */
export type SweepRefusal =
  | "notAJoint" // fixed, spherical, suppressed, hidden parts, or both ends on one body
  | "grounded" // both ends stand on the ground: nothing moves
  | "loop" // its ends are also joined another way, so its other joints must move too
  | "coupledLoop" // the same, for a joint a gear, belt or screw moves with it

export interface JointSweep {
  mateId: MateId
  type: "revolute" | "prismatic"
  /** The mate's coordinate at the design pose (rad, or mm). */
  zero: number
  limits: { min: number; max: number } | null
  /** The joints a coupling moves with it. */
  coupled: MateId[]
  /** Bodies that move at all, by id. */
  moving: ReadonlySet<PartId>
  /** Each moving body's world motion from the design pose with the joint at coordinate `q`. */
  motion: (q: number) => Map<PartId, Rigid>
  /** Coupled joints that `q` takes past their own limits. */
  overLimits: (q: number) => MateId[]
}

/** The world motion of a joint's B side by `delta`, its A side still. */
function jointMotion(j: PhysicsJointModel, delta: number): Rigid {
  if (j.type === "prismatic") return { q: IDENTITY_RIGID.q, t: scale(j.axis, delta) }
  const s = Math.sin(delta / 2)
  const q: Rigid["q"] = [j.axis[0] * s, j.axis[1] * s, j.axis[2] * s, Math.cos(delta / 2)]
  const t: Vec3 = sub(j.pointMm, rotate(q, j.pointMm)) // about the hinge's own point
  return { q, t }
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
 * A joint taken through its travel (PLAN 20.1), by forward kinematics from the design pose:
 * the joint and those coupled to it move, every other joint stays as it is, and what is mated
 * to a moving body goes with it. Bodies on the ground stay; a mechanism that floats stands on
 * the body of the mate's anchor A. Closed loops are refused: their other joints would have to
 * be solved for.
 */
export function jointSweep(
  model: PhysicsModel,
  mateId: MateId
): { ok: true; sweep: JointSweep } | { ok: false; reason: SweepRefusal } {
  const joint = model.joints.find((j) => j.mateId === mateId)
  if (!joint || joint.type === "spherical") return { ok: false, reason: "notAJoint" }
  const { type } = joint
  const grounded = new Set(model.bodies.filter((b) => b.grounded).map((b) => b.id))
  if (grounded.has(joint.bodyA) && grounded.has(joint.bodyB))
    return { ok: false, reason: "grounded" }

  const links = new Map<PartId, PhysicsJointModel[]>()
  for (const j of model.joints)
    for (const id of [j.bodyA, j.bodyB]) links.set(id, [...(links.get(id) ?? []), j])

  /** Bodies in reach of `starts`, with the joint each was reached through, nearest first. */
  const walk = (starts: Iterable<PartId>, without?: MateId) => {
    const via = new Map<PartId, PhysicsJointModel | null>()
    for (const s of starts) via.set(s, null)
    const queue = [...via.keys()]
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i] ?? joint.bodyA
      for (const j of links.get(at) ?? []) {
        if (j.mateId === without) continue
        const far = j.bodyA === at ? j.bodyB : j.bodyA
        if (via.has(far)) continue
        via.set(far, j)
        queue.push(far)
      }
    }
    return via
  }
  /** Whether a joint's ends are joined without it (all ground is one body). */
  const closesLoop = (j: PhysicsJointModel) => {
    const from = walk([j.bodyA], j.mateId)
    if (from.has(j.bodyB)) return true
    const to = walk([j.bodyB], j.mateId)
    return [...grounded].some((g) => from.has(g)) && [...grounded].some((g) => to.has(g))
  }
  const rates = gearing(model, mateId)
  if (closesLoop(joint)) return { ok: false, reason: "loop" }
  const driven = model.joints.filter((j) => rates.has(j.mateId))
  if (driven.some((j) => j !== joint && closesLoop(j))) return { ok: false, reason: "coupledLoop" }

  // The tree every motion is carried along: from the ground, then whatever floats.
  const tree = walk(grounded)
  for (const j of driven)
    if (!tree.has(j.bodyA))
      for (const [id, through] of walk([j.bodyA])) if (!tree.has(id)) tree.set(id, through)

  const motion = (q: number) => {
    const out = new Map<PartId, Rigid>()
    for (const [id, j] of tree) {
      if (!j) continue
      const near = j.bodyA === id ? j.bodyB : j.bodyA
      const rate = rates.get(j.mateId)
      const carried = out.get(near)
      if (rate === undefined) {
        if (carried) out.set(id, carried)
        continue
      }
      const delta = (q - joint.zero) * rate * (j.bodyB === id ? 1 : -1)
      out.set(id, compose(carried ?? IDENTITY_RIGID, jointMotion(j, delta)))
    }
    return out
  }
  return {
    ok: true,
    sweep: {
      mateId,
      type,
      zero: joint.zero,
      limits: joint.limits ? { ...joint.limits } : null,
      coupled: [...rates.keys()].filter((id) => id !== mateId),
      moving: new Set(motion(joint.zero + 1).keys()),
      motion,
      overLimits: (q) =>
        driven.flatMap((j) => {
          if (j === joint || !j.limits) return []
          const at = j.zero + (q - joint.zero) * (rates.get(j.mateId) ?? 0)
          const slack = 1e-9 * Math.max(1, Math.abs(at))
          return at < j.limits.min - slack || at > j.limits.max + slack ? [j.mateId] : []
        }),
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
