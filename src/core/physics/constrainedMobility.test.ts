import { describe, expect, it } from "vitest"
import type { Vec3 } from "@/core/schema"
import { mechanismAnswer, type MobileBody, type MobileJoint } from "./constrainedMobility"

const FIXED: MobileBody = { invMass: 0, invInertia: [0, 0, 0, 0, 0, 0], com: [0, 0, 0] }
const body = (com: Vec3, mass: number, inertia: number): MobileBody => {
  const i = 1 / inertia
  return { invMass: 1 / mass, invInertia: [i, 0, 0, i, 0, i], com }
}
const hinge = (a: number, b: number, point: Vec3): MobileJoint => ({
  a,
  b,
  type: "revolute",
  point,
  axis: [0, 0, 1],
})

describe("the mobility of joints that hold each other (PLAN 24.2)", () => {
  it("a hinged arm turns with its inertia about the hinge, not about its middle", () => {
    const { mobility } = mechanismAnswer(
      [FIXED, body([50, 0, 0], 2, 1000)],
      [hinge(0, 1, [0, 0, 0])],
      [],
      [0]
    )
    expect(mobility[0]?.[0]).toBeCloseTo(1 / (1000 + 2 * 50 * 50), 12)
  })

  it("two links agree with the textbook mass matrix of a two-link arm", () => {
    // m = 1, 2; I = 300, 700; L1 = 100, centres at 50 and 100 + 40; straight.
    const { mobility: m } = mechanismAnswer(
      [FIXED, body([50, 0, 0], 1, 300), body([140, 0, 0], 2, 700)],
      [hinge(0, 1, [0, 0, 0]), hinge(1, 2, [100, 0, 0])],
      [],
      [0, 1]
    )
    const h11 = 300 + 50 ** 2 + 700 + 2 * 140 ** 2
    const h12 = 700 + 2 * 40 * 140
    const h22 = 700 + 2 * 40 ** 2
    const det = h11 * h22 - h12 ** 2
    expect(m[0]?.[0]).toBeCloseTo(h22 / det, 10)
    expect(m[0]?.[1]).toBeCloseTo(-h12 / det, 10)
    expect(m[1]?.[1]).toBeCloseTo(h11 / det, 10)
  })

  it("a gear pair reflects the driven wheel by the ratio squared", () => {
    const { mobility, pushes } = mechanismAnswer(
      [FIXED, body([0, 0, 0], 1, 100), body([30, 0, 0], 1, 900)],
      [hinge(0, 1, [0, 0, 0]), hinge(0, 2, [30, 0, 0])],
      [{ a: 0, b: 1, ratio: -1 / 3 }],
      [0]
    )
    expect(mobility[0]?.[0]).toBeCloseTo(1 / (100 + 900 / 9), 10)
    // Half of the torque turns the wheel: 1/2 stays on its own shaft, 3/2 back on the wheel's.
    expect(pushes[0]?.[6 + 5]).toBeCloseTo(0.5, 10)
    expect(pushes[0]?.[12 + 5]).toBeCloseTo(-1.5, 10)
  })

  it("weight on a hinged arm leaves what turns it, and pushes that keep it on its hinge", () => {
    const bodies = [FIXED, body([50, 0, 0], 2, 1000)]
    const { weight } = mechanismAnswer(bodies, [hinge(0, 1, [0, 0, 0])], [], [0], [0, -10, 0])
    // α = m·g·r / (I + m·r²); the middle falls at α·r.
    const alpha = (2 * 10 * 50) / (1000 + 2 * 50 * 50)
    expect(weight[6 + 5]).toBeCloseTo(-1000 * alpha, 8)
    expect(weight[6 + 1]).toBeCloseTo(-2 * alpha * 50, 8)
  })

  it("a slide moves its mass, and a joint closing a loop twice over changes nothing", () => {
    const slide: MobileJoint = { a: 0, b: 1, type: "prismatic", point: [7, 0, 0], axis: [0, 1, 0] }
    const bodies = [FIXED, body([0, 0, 0], 4, 100)]
    expect(mechanismAnswer(bodies, [slide], [], [0]).mobility[0]?.[0]).toBeCloseTo(0.25, 10)
    expect(mechanismAnswer(bodies, [slide, slide], [], [0]).mobility[0]?.[0]).toBeCloseTo(0.25, 10)
  })
})
