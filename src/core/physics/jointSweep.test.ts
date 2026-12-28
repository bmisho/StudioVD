import { describe, expect, it } from "vitest"
import { applyPoint, IDENTITY_RIGID } from "@/core/math/rigid"
import type { MateId, PartId, Vec3 } from "@/core/schema"
import { jointSweep, sweepPositions, MAX_SWEEP_STEPS } from "./jointSweep"
import type { PhysicsBodyModel, PhysicsJointModel, PhysicsModel } from "./modelTypes"

const Z: Vec3 = [0, 0, 1]
const body = (id: string, grounded = false): PhysicsBodyModel => ({
  id: id as PartId,
  positionMm: [0, 0, 0],
  grounded,
  parts: [],
})
const joint = (
  a: string,
  b: string,
  pointMm: Vec3,
  extra: Partial<PhysicsJointModel> = {}
): PhysicsJointModel => ({
  mateId: `${a}${b}` as MateId,
  type: "revolute",
  bodyA: a as PartId,
  bodyB: b as PartId,
  pointMm,
  axis: Z,
  zero: 0,
  contactsEnabled: true,
  ...extra,
})
const model = (
  bodies: PhysicsBodyModel[],
  joints: PhysicsJointModel[],
  couplings: PhysicsModel["couplings"] = []
): PhysicsModel => ({ bodies, joints, couplings })
const of = (m: PhysicsModel, id: string) => {
  const s = jointSweep(m, id as MateId)
  if (!s.ok) throw new Error(s.reason)
  return s.sweep
}
const at = (s: ReturnType<typeof of>, q: number, id: string, p: Vec3) =>
  applyPoint(s.motion(q).get(id as PartId) ?? IDENTITY_RIGID, p)
const near = (got: Vec3, want: Vec3) =>
  got.forEach((v, i) => expect(v).toBeCloseTo(want[i] ?? NaN, 9))

describe("joint sweep (PLAN 20.1)", () => {
  const chain = model(
    [body("g", true), body("a"), body("b")],
    [joint("g", "a", [10, 0, 0]), joint("b", "a", [20, 0, 0])]
  )

  it("turns the far side about the hinge and carries what is mated to it", () => {
    const s = of(chain, "ga")
    expect([...s.moving].sort()).toEqual(["a", "b"])
    near(at(s, Math.PI / 2, "a", [20, 0, 0]), [10, 10, 0])
    near(at(s, Math.PI / 2, "b", [30, 0, 0]), [10, 20, 0])
    near(at(s, 0, "b", [30, 0, 0]), [30, 0, 0])
  })

  it("turns the A side the other way when B is the one held", () => {
    const s = of(chain, "ba") // b turns; a hangs on the ground
    expect([...s.moving]).toEqual(["b"])
    near(at(s, Math.PI / 2, "b", [30, 0, 0]), [20, -10, 0])
  })

  it("starts from where the design pose stands in the joint's own coordinate", () => {
    const s = of(model(chain.bodies.slice(0, 2), [joint("g", "a", [0, 0, 0], { zero: 1 })]), "ga")
    near(at(s, 1, "a", [5, 0, 0]), [5, 0, 0])
  })

  it("moves coupled joints by their ratio, and says when they pass their limits", () => {
    const m = model(
      [body("g", true), body("a"), body("r")],
      [
        joint("g", "a", [0, 0, 0]),
        joint("g", "r", [0, 0, 0], {
          type: "prismatic",
          axis: [1, 0, 0],
          limits: { min: -10, max: 10 },
        }),
      ],
      [{ id: "belt:x", mateA: "ga" as MateId, mateB: "gr" as MateId, ratio: 8 }]
    )
    const pinion = of(m, "ga")
    expect(pinion.coupled).toEqual(["gr"])
    near(at(pinion, 1, "r", [0, 0, 0]), [8, 0, 0])
    expect(pinion.overLimits(1)).toEqual([])
    expect(pinion.overLimits(1.5)).toEqual(["gr"])
    near(at(of(m, "gr"), 8, "a", [1, 0, 0]), [Math.cos(1), Math.sin(1), 0]) // and back
  })

  it("a floating mechanism stands on the mate's A side", () => {
    const s = of(model([body("a"), body("b")], [joint("a", "b", [0, 0, 0])]), "ab")
    expect([...s.moving]).toEqual(["b"])
  })

  it("refuses what it cannot sweep, with the reason", () => {
    // Three hinges in a triangle, here a flat one, hold each other.
    const loop = model(chain.bodies, [...chain.joints, joint("g", "b", [30, 0, 0])])
    expect(jointSweep(loop, "ga" as MateId)).toEqual({ ok: false, reason: "locked" })
    const twoGrounds = model([body("g", true), body("h", true)], [joint("g", "h", [0, 0, 0])])
    expect(jointSweep(twoGrounds, "gh" as MateId)).toEqual({ ok: false, reason: "grounded" })
    // So do two hinges to the ground, though to two bodies of it.
    const bridge = model(
      [body("g", true), body("h", true), body("a")],
      [joint("g", "a", [0, 0, 0]), joint("h", "a", [5, 0, 0])]
    )
    expect(jointSweep(bridge, "ga" as MateId)).toEqual({ ok: false, reason: "locked" })
    expect(jointSweep(chain, "none" as MateId)).toEqual({ ok: false, reason: "notAJoint" })
  })

  it("positions hold both ends and the design pose, and are never too many", () => {
    expect(sweepPositions(-10, 10, 5, 2)).toEqual([-10, -6, -2, 2, 6, 10])
    expect(sweepPositions(0, 10, 5, 20)).toEqual([0, 5, 10, 15, 20])
    expect(sweepPositions(3, 3, 1, 3)).toEqual([3])
    expect(sweepPositions(0, 1000, 0.001, 333).length).toBeLessThanOrEqual(MAX_SWEEP_STEPS)
  })
})
