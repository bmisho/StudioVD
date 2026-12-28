import { describe, expect, it } from "vitest"
import type { Rigid } from "@/core/math/rigid"
import type { Vec3 } from "@/core/schema"
import { checkCable, lengthThatFits } from "./cableChecks"
import type { Cable } from "./cableMesh"

const UP: Rigid["q"] = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] // z to +y
const at = (t: Vec3, q = UP): Rigid => ({ t, q })

/** A 1.6 mm wire, straight for 3 mm out of each end: 3.2 mm inside, 4 mm on its centreline. */
const cable = (lengthMm: number, extra: Partial<Cable> = {}) =>
  ({
    kind: "cable",
    outerMm: 1.6,
    conductors: 1,
    pitchMm: 12,
    slack: "arc",
    leadMm: 3,
    lengthMm,
    via: [],
    ...extra,
  }) as unknown as Cable

const R = 4
/** Up, over and down between two ends facing up `d` apart: two quarter turns and a straight. */
const over = (d: number) => 6 + Math.PI * R + (d - 2 * R)

/** The same, too close for that: outwards first, then round the top (a Dubins path). */
const teardrop = (d: number) => {
  const turn = Math.acos((R + d / 2) / (2 * R))
  return 6 + 2 * R * turn + R * (Math.PI + 2 * turn)
}
const lies = (lengthMm: number, d: number, extra?: Partial<Cable>) =>
  checkCable(cable(lengthMm, extra), [at([0, 0, 0]), at([d, 0, 0])]).bendOk

describe("whether a cable can lie without a tight bend (PLAN 20.5)", () => {
  it.each([12, 20, 40, 100, 300])("fits over ends %d mm apart, however its slack is drawn", (d) => {
    for (const k of [1.03, 1.1, 1.3]) expect(lies(over(d) * k, d), `× ${k}`).toBe(true)
  })

  it.each([3, 5])("ends %d mm apart need the length of the shortest path", (d) => {
    const least = teardrop(d)
    expect(lies(least * 0.93, d)).toBe(false)
    expect(lies(least * 1.05, d)).toBe(true)
    expect(lies(least * 2, d)).toBe(true)
  })

  it("holds a thicker wire, a pair or the user's own limit to its own radius", () => {
    expect(lies(teardrop(3) * 1.05, 3, { minBendMm: 6 })).toBe(false)
    expect(lies(teardrop(3) * 0.8, 3, { minBendMm: 1 })).toBe(true)
    expect(lies(teardrop(5) * 1.05, 5, { conductors: 2 })).toBe(false) // 9.6 mm inside
  })

  it("goes round a part in the way, or cannot for want of length", () => {
    // A block over the ends: the wire has to stay below y = 9.
    const under = (p: Vec3, r: number): Vec3 | null =>
      p[1] > 9 - r ? [p[0], 9 - r - 0.15, p[2]] : null
    const ends = [at([0, 0, 0]), at([40, 0, 0])]
    expect(checkCable(cable(over(40) * 1.03), ends, under)).toEqual({ bendOk: true, issues: [] })
    const low = (p: Vec3, r: number): Vec3 | null =>
      p[1] > 5 - r ? [p[0], 5 - r - 0.15, p[2]] : null
    expect(checkCable(cable(over(40) * 1.03), ends, low).bendOk).toBe(false)
  })

  it("finds a length that fits, about the least there is, or says none does", () => {
    const ends = [at([0, 0, 0]), at([3, 0, 0])]
    const found = lengthThatFits(cable(12), ends) ?? 0
    expect(found).toBeGreaterThan(teardrop(3) * 0.95)
    expect(found).toBeLessThan(teardrop(3) * 1.25)
    // Under a lid that leaves no height to turn in, no length helps.
    const lid = (p: Vec3, r: number): Vec3 | null =>
      p[1] > 4.5 - r ? [p[0], 4.5 - r - 0.15, p[2]] : null
    expect(lengthThatFits(cable(12), ends, lid)).toBeNull()
  })
})
