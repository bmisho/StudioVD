import { scale } from "@/core/math/vec3"
import type { MateId, Vec3 } from "@/core/schema"
import type { JointMotion } from "@/core/sim/engine/types"
import { mmToM, mToMm, newtonsToWorldForce } from "@/core/units"
import type { PhysicsJoint, PhysicsScene } from "./buildPhysicsScene"
import { jointRate, readJoint } from "./jointState"
import { mechanismsOf } from "./mechanisms"

// Power on (PLAN 24.2): before every physics step the circuit is solved with the joints as they
// move now, and what it puts on them is added as a torque or force, with gravity on the parts.

/**
 * What slows parts down with the power on, 1/s: bearings and air. An assumption, a twentieth of
 * what brings released parts to rest in plain test mode, which would hold a motor back.
 */
export const POWERED_DAMPING_PER_S = 0.5

/** One step of the circuit: the joints as they move, in; what each block puts on its joint, out. */
export type Drive = (
  joints: Readonly<Record<string, JointMotion>>,
  dt: number
) => Readonly<Record<string, number>>

export interface Power {
  step: (dt: number) => void
}

/** Share of the gap between a joint's place and the circuit's reckoning given back each step. */
const RECKONING_GAIN = 0.2

interface Driven {
  node: string
  joint: PhysicsJoint
  /** SI per world unit of speed; world units per N·m or N. */
  toSi: number
  toWorld: number
  /** Where it started, rad or mm. */
  start: number
  /** SI: the speed a step ago, what was put on it then, and how far its speeds add up to. */
  speed: number
  flow: number
  reckoned: number
}

function drivenJoint(scene: PhysicsScene, node: string, mate: MateId): Driven[] {
  const joint = scene.joints.find((j) => j.model.mateId === mate)
  if (!joint || joint.model.type === "spherical") return []
  const turning = joint.model.type === "revolute"
  const toSi = turning ? 1 : mmToM(1)
  const toWorld = newtonsToWorldForce(turning ? mToMm(1) : 1)
  return [{ node, joint, toSi, toWorld, start: readJoint(joint), speed: 0, flow: 0, reckoned: 0 }]
}

/**
 * Couples the circuit to the run (PLAN 24.2). The two are solved in turns, so a stiff motor (a
 * servo that holds, a big gearbox) would overshoot if it only saw the speed that was. It gets how
 * the joints will answer instead: the speed next step if nothing changed, less what the last
 * pushes gave, plus `give` for each unit of the new ones. Whatever else acts on a joint (gravity,
 * a contact, a hand) is in the change just seen. The speeds the circuit saw sum to a slightly
 * different angle than the joint's; a share of that comes back each step, so a servo ends where
 * the part is, not where it reckoned it to be.
 */
export function createPower(
  scene: PhysicsScene,
  driven: Readonly<Record<string, MateId>>,
  gravity: Vec3,
  drive: Drive
): Power {
  const joints = Object.entries(driven).flatMap(([node, mate]) => drivenJoint(scene, node, mate))
  const mechanisms = mechanismsOf(
    scene,
    joints.map((d) => d.joint),
    scale(gravity, newtonsToWorldForce(1))
  )

  const motionOf = (d: Driven, mobility: readonly number[], dt: number): JointMotion => {
    const speed = jointRate(d.joint) * d.toSi
    const off = (readJoint(d.joint) - d.start) * d.toSi - d.reckoned
    let free = speed + (speed - d.speed) + (RECKONING_GAIN * off) / dt
    const give: Record<string, number> = {}
    for (const [k, other] of joints.entries()) {
      const g = dt * d.toSi * (mobility[k] ?? 0) * other.toWorld
      if (g === 0) continue
      give[other.node] = g
      free -= g * other.flow
    }
    d.speed = speed
    return { free, give }
  }

  return {
    step: (dt) => {
      const { mobility, pushes, weight } = mechanisms.answer()
      mechanisms.push(weight, 1)
      mechanisms.pullTheRest()
      const motions: Record<string, JointMotion> = {}
      for (const [i, d] of joints.entries()) motions[d.node] = motionOf(d, mobility[i] ?? [], dt)
      const flows = drive(motions, dt)
      for (const d of joints) {
        const f = flows[d.node] ?? 0
        d.flow = Number.isFinite(f) ? f : 0
      }
      for (const [i, d] of joints.entries()) {
        const { free = 0, give = {} } = motions[d.node] ?? {}
        d.reckoned += joints.reduce((w, k) => w + (give[k.node] ?? 0) * k.flow, free) * dt
        const push = pushes[i]
        if (push) mechanisms.push(push, d.flow * d.toWorld)
      }
    },
  }
}
