import { describe, expect, it } from "vitest"
import { applyPoint, IDENTITY_RIGID } from "@/core/math/rigid"
import type { MateId, PartId, Vec3 } from "@/core/schema"
import { jointSweep } from "./jointSweep"
import type { PhysicsJointModel, PhysicsModel } from "./modelTypes"

const Z: Vec3 = [0, 0, 1]
type Extra = Partial<PhysicsJointModel>
const joint = (a: string, b: string, pointMm: Vec3, extra: Extra = {}): PhysicsJointModel => ({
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
const model = (names: string, joints: PhysicsJointModel[]): PhysicsModel => ({
  bodies: [...names].map((id) => ({
    id: id as PartId,
    positionMm: [0, 0, 0],
    grounded: id === "g",
    parts: [],
  })),
  joints,
  couplings: [],
})
const of = (m: PhysicsModel, id: string) => {
  const s = jointSweep(m, id as MateId)
  if (!s.ok) throw new Error(s.reason)
  return s.sweep
}
type Sweep = ReturnType<typeof of>
const at = (s: Sweep, q: number, id: string, p: Vec3) =>
  applyPoint(s.motion(q).get(id as PartId) ?? IDENTITY_RIGID, p)
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Crank from O, coupler, rocker to the ground at `d`; the crank stands at `start` rad. */
function fourBar(a: number, b: number, c: number, d: number, start: number) {
  const A: Vec3 = [a * Math.cos(start), a * Math.sin(start), 0]
  const D: Vec3 = [d, 0, 0]
  const e = apart(A, D)
  const along = (b * b - c * c + e * e) / (2 * e)
  const up = Math.sqrt(b * b - along * along)
  const [ux, uy] = [(D[0] - A[0]) / e, (D[1] - A[1]) / e]
  const B: Vec3 = [A[0] + along * ux - up * uy, A[1] + along * uy + up * ux, 0]
  const m = model("gabc", [
    joint("g", "a", [0, 0, 0]),
    joint("a", "b", A),
    joint("b", "c", B),
    joint("g", "c", D),
  ])
  return { m, A, B, D }
}

describe("linkages (PLAN 21.1)", () => {
  it("a crank-rocker turns all the way round with its bars their own length", () => {
    const { m, A, B, D } = fourBar(20, 60, 50, 70, 1) // Grashof: 20 + 70 < 60 + 50
    const s = of(m, "ga")
    expect([...s.moving].sort()).toEqual(["a", "b", "c"])
    expect([...s.following].sort()).toEqual(["ab", "bc", "gc"])
    expect(s.reach(2 * Math.PI)).toBeCloseTo(2 * Math.PI, 12)
    for (let q = -3; q <= 6; q += 0.37) {
      const [a, b] = [at(s, q, "a", A), at(s, q, "b", B)]
      expect(a[0]).toBeCloseTo(20 * Math.cos(1 + q), 6)
      expect(apart(a, at(s, q, "b", A))).toBeLessThan(1e-6)
      expect(apart(b, at(s, q, "c", B))).toBeLessThan(1e-6)
      expect(apart(b, D)).toBeCloseTo(50, 6)
    }
    // Once round it is where it began: the same branch all the way.
    expect(apart(at(s, 2 * Math.PI, "c", B), B)).toBeLessThan(1e-5)
  })

  it("still turns when its axes are parallel only as well as a mesh tells", () => {
    const { m } = fourBar(20, 60, 50, 70, 1)
    m.joints.forEach((j, i) => (j.axis = [3e-7 * i, -2e-7 * (i % 2), 1]))
    expect(of(m, "ga").reach(6)).toBe(6)
  })

  it("the rocker stops at its dead points, and says where", () => {
    const { m, D, B } = fourBar(20, 60, 50, 70, 1)
    const s = of(m, "gc")
    // Crank and coupler in line: the rocker's end is 80 or 40 from the crank's axis.
    const angle = (r: number) => Math.acos((70 * 70 + 50 * 50 - r * r) / (2 * 70 * 50))
    const now = Math.PI - Math.atan2(B[1], B[0] - D[0])
    const [open, shut] = [now - angle(80), now - angle(40)]
    expect(s.reach(-3)).toBeCloseTo(Math.min(open, shut), 3)
    expect(s.reach(3)).toBeCloseTo(Math.max(open, shut), 3)
    expect(s.motion(3).size).toBe(3) // held at the end of its travel
  })

  it("a parallelogram keeps its coupler level, through the positions where it lies flat", () => {
    const m = model("gabc", [
      joint("g", "a", [0, 0, 0]),
      joint("a", "b", [0, 20, 0]),
      joint("b", "c", [50, 20, 0]),
      joint("g", "c", [50, 0, 0]),
    ])
    const s = of(m, "ga")
    for (const q of [Math.PI / 2, 3, -Math.PI / 2, -2, 5]) {
      const [l, r] = [at(s, q, "b", [0, 20, 0]), at(s, q, "b", [50, 20, 0])]
      expect(apart(r, [l[0] + 50, l[1], 0])).toBeLessThan(1e-3)
      expect(l[1]).toBeCloseTo(20 * Math.cos(q), 4)
    }
  })

  it("two hinges in one line turn together, as on a lid", () => {
    const pair = [
      joint("g", "a", [0, 0, 0]),
      joint("g", "a", [0, 0, 40], { mateId: "two" as MateId }),
    ]
    const s = of(model("ga", pair), "ga")
    expect(at(s, 1, "a", [10, 0, 0])[0]).toBeCloseTo(10 * Math.cos(1), 9)
    expect(s.following).toEqual(["two"])
  })

  it("a slider-crank slides by the textbook law", () => {
    const [r, l] = [10, 35]
    const start = 0.6
    const x = (t: number) => r * Math.cos(t) + Math.sqrt(l * l - (r * Math.sin(t)) ** 2)
    const P: Vec3 = [x(start), 0, 0]
    const m = model("gabc", [
      joint("g", "a", [0, 0, 0]),
      joint("a", "b", [r * Math.cos(start), r * Math.sin(start), 0]),
      joint("b", "c", P),
      joint("g", "c", P, { type: "prismatic", axis: [1, 0, 0], limits: { min: -1, max: 100 } }),
    ])
    const s = of(m, "ga")
    for (const q of [-1, 0.5, 2, 4]) {
      const p = at(s, q, "c", P)
      expect(p[0]).toBeCloseTo(x(start + q), 6)
      expect(Math.abs(p[1]) + Math.abs(p[2])).toBeLessThan(1e-6)
    }
    expect(s.overLimits(0)).toEqual([])
    expect(s.overLimits(2)).toEqual(["gc"])
    // Driven from the slide instead: it goes as far as the crank lets it.
    expect(of(m, "gc").reach(100)).toBeCloseTo(r + l - P[0], 3)
  })

  it("a rod on two ball joints may spin; that decides nothing", () => {
    const m = model("garc", [
      joint("g", "a", [0, 0, 0]),
      joint("a", "r", [20, 0, 0], { type: "spherical" }),
      joint("r", "c", [20, 0, 60], { type: "spherical" }),
      joint("g", "c", [0, 0, 60]),
    ])
    const s = of(m, "ga")
    expect(apart(at(s, 1, "a", [20, 0, 0]), at(s, 1, "r", [20, 0, 0]))).toBeLessThan(1e-6)
    expect(apart(at(s, 1, "r", [20, 0, 60]), at(s, 1, "c", [20, 0, 60]))).toBeLessThan(1e-6)
    expect(apart(at(s, 1, "c", [20, 0, 60]), [0, 0, 60])).toBeCloseTo(20, 6)
  })

  it("carries what hangs on a linkage, and leaves a loop elsewhere alone", () => {
    const { m, B } = fourBar(20, 60, 50, 70, 1)
    m.bodies.push(...model("xyz", []).bodies)
    m.joints.push(
      joint("b", "x", B),
      joint("g", "y", [200, 0, 0]),
      joint("y", "z", [210, 0, 0]),
      joint("g", "z", [205, 9, 0])
    )
    const s = of(m, "ga")
    expect([...s.moving].sort()).toEqual(["a", "b", "c", "x"])
    expect(apart(at(s, 1, "x", B), at(s, 1, "b", B))).toBeLessThan(1e-9)
  })

  it("refuses a loop that cannot move and one this joint does not decide", () => {
    const triangle = model("gab", [
      joint("g", "a", [0, 0, 0]),
      joint("a", "b", [10, 0, 0]),
      joint("g", "b", [5, 9, 0]),
    ])
    expect(jointSweep(triangle, "ga" as MateId)).toEqual({ ok: false, reason: "locked" })
    const fiveBar = model("gabcd", [
      joint("g", "a", [0, 0, 0]),
      joint("a", "b", [0, 30, 0]),
      joint("b", "c", [30, 50, 0]),
      joint("c", "d", [60, 30, 0]),
      joint("g", "d", [60, 0, 0]),
    ])
    expect(jointSweep(fiveBar, "ga" as MateId)).toEqual({ ok: false, reason: "loose" })
  })
})
