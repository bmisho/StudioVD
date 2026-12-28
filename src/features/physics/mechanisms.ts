import {
  mechanismAnswer,
  type Answer,
  type MobileBody,
  type MobileJoint,
} from "@/core/physics/constrainedMobility"
import type { Vec3 } from "@/core/schema"
import type { PhysicsBody, PhysicsJoint, PhysicsScene } from "./buildPhysicsScene"
import { jointAxisNow, jointPointsNow } from "./jointState"

// The parts a powered run moves (PLAN 24.2), as `core/physics/constrainedMobility` takes them.
// Its cost grows with the cube of the bodies in the driven mechanisms (fixed-mated parts are one
// body): a few tens of them step in milliseconds, more run slower than real time.

const FIXED: MobileBody = { invMass: 0, invInertia: [0, 0, 0, 0, 0, 0], com: [0, 0, 0] }

function bodyOf({ body }: PhysicsBody): MobileBody {
  if (!body.isDynamic()) return FIXED
  const w = body.effectiveWorldInvInertia()
  const { x, y, z } = body.worldCom()
  const com: Vec3 = [x, y, z]
  return { invMass: body.invMass(), invInertia: [w.m11, w.m12, w.m13, w.m22, w.m23, w.m33], com }
}

/** Bodies the ground holds through joints: gravity acts on them. Loose parts stay put. */
function hung(scene: PhysicsScene): PhysicsBody[] {
  const reached = new Set(scene.all.filter((b) => !b.body.isDynamic()))
  for (const body of reached)
    for (const j of scene.joints) {
      if (j.a === body) reached.add(j.b)
      if (j.b === body) reached.add(j.a)
    }
  return scene.dynamic.filter((b) => reached.has(b))
}

/** `driven` and every joint that moves with them; the ground is where a mechanism ends. */
function movingWith(scene: PhysicsScene, driven: readonly PhysicsJoint[]): PhysicsJoint[] {
  const joints = new Set(driven)
  for (const j of joints) {
    const bodies = [j.a, j.b].filter((b) => b.body.isDynamic())
    for (const k of scene.joints) if (bodies.includes(k.a) || bodies.includes(k.b)) joints.add(k)
    for (const c of scene.couplings) if (c.a === j || c.b === j) joints.add(c.a).add(c.b)
  }
  return [...joints]
}

export interface Mechanisms {
  /** How the driven joints answer now, and what gravity puts on their mechanisms. */
  answer: () => Answer
  /** Adds a force and torque (six numbers per body, about its centre) for the next step. */
  push: (wrench: Float64Array, times: number) => void
  /** Gravity on the other parts that hang from the ground: Rapier's joints share it out. */
  pullTheRest: () => void
}

/** The mechanisms the `driven` joints are part of. `gravity`: world force per kg. */
export function mechanismsOf(
  scene: PhysicsScene,
  driven: readonly PhysicsJoint[],
  gravity: Vec3
): Mechanisms {
  const joints = movingWith(scene, driven)
  const bodies = [...new Set(joints.flatMap((j) => [j.a, j.b]))]
  const index = new Map(bodies.map((b, i) => [b, i]))
  const rest = hung(scene).filter((b) => !index.has(b))
  const couplings = scene.couplings.flatMap((c) => {
    const [a, b] = [joints.indexOf(c.a), joints.indexOf(c.b)]
    return a < 0 || b < 0 ? [] : [{ a, b, ratio: c.model.ratio }]
  })
  const asked = driven.map((j) => joints.indexOf(j))
  const now = (j: PhysicsJoint): MobileJoint => ({
    a: index.get(j.a) ?? -1,
    b: index.get(j.b) ?? -1,
    type: j.model.type,
    point: jointPointsNow(j)[0],
    axis: jointAxisNow(j),
  })
  return {
    answer: () => mechanismAnswer(bodies.map(bodyOf), joints.map(now), couplings, asked, gravity),
    push: (wrench, times) => {
      if (times === 0) return
      bodies.forEach(({ body }, i) => {
        if (!body.isDynamic()) return
        const at = (k: number) => times * (wrench[6 * i + k] ?? 0)
        body.addForce({ x: at(0), y: at(1), z: at(2) }, true)
        body.addTorque({ x: at(3), y: at(4), z: at(5) }, true)
      })
    },
    pullTheRest: () => {
      for (const { body } of rest) {
        const m = body.mass()
        body.addForce({ x: m * gravity[0], y: m * gravity[1], z: m * gravity[2] }, true)
      }
    },
  }
}
