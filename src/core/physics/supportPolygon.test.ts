import { describe, expect, it } from "vitest"
import { createTestRig } from "@/core/scene/testRig"
import { createEmptyDocument } from "@/core/schema"
import { groundContacts } from "./groundContacts"
import { convexHull2, supportOf, type GroundPoint } from "./supportPolygon"

const SQUARE: GroundPoint[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
]

describe("support polygon (PLAN 18.7)", () => {
  it("the hull drops inner, repeated and collinear points", () => {
    const hull = convexHull2([...SQUARE, [50, 50], [50, 0], [0, 0]])
    expect(hull).toHaveLength(4)
    for (const p of SQUARE) expect(hull).toContainEqual(p)
  })

  it("margin to the nearest edge, and atan(margin / height)", () => {
    const s = supportOf(SQUARE, [30, 30, 50])
    expect(s?.marginMm).toBeCloseTo(30, 12)
    expect(s?.tipAngleDeg).toBeCloseTo(45, 12)
  })

  it("is negative once the CoG is past an edge, diagonally past a corner too", () => {
    expect(supportOf(SQUARE, [110, 10, 50])?.marginMm).toBeCloseTo(-10, 12)
    expect(supportOf(SQUARE, [103, 10, 104])?.marginMm).toBeCloseTo(-5, 12)
    expect(supportOf(SQUARE, [110, 10, 50])?.tipAngleDeg).toBeCloseTo(-45, 12)
  })

  it("a line or a point holds nothing; no contact is no support", () => {
    const line: GroundPoint[] = [
      [0, 0],
      [100, 0],
    ]
    expect(supportOf(line, [50, 10, 0])?.marginMm).toBe(0)
    expect(supportOf(line, [50, 10, 3])?.marginMm).toBeCloseTo(-3, 12)
    expect(supportOf([[0, 0]], [3, 10, 4])?.marginMm).toBeCloseTo(-5, 12)
    expect(supportOf([], [0, 1, 0])).toBeNull()
  })

  it("contacts are the vertices near the ground, or the box's corners without a mesh", () => {
    const rig = createTestRig()
    const doc = createEmptyDocument("0.1.0")
    for (const a of rig.assets) doc.assets[a.id] = a
    const [base] = rig.parts // 120 × 80 × 60 mm, centred on its origin
    if (!base) throw new Error("rig incomplete")
    base.pose = { positionMm: [0, 40, 0], quaternion: [0, 0, 0, 1] }
    expect(groundContacts(doc, base, null)).toHaveLength(4)
    const feet = [-60, -40, 0, 60, -40, 0, 0, -40.4, 30, 0, -39, -30]
    expect(groundContacts(doc, base, feet)).toHaveLength(3) // the last foot is 1 mm up
    base.pose.positionMm = [0, 41, 0]
    expect(groundContacts(doc, base, null)).toEqual([])
  })
})
