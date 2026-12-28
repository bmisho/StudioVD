// @vitest-environment node
import { BoxGeometry } from "three"
import { describe, expect, it } from "vitest"
import { newId, type Connector, type ConnectorId, type Part } from "@/core/schema"
import { jointSweep } from "@/core/physics/jointSweep"
import { physicsModelFromDocument } from "@/core/physics/physicsModel"
import { mechanism } from "@/features/physics/testing/mechanism"
import { motionCheck } from "./motionSweep"
import type { MotionInput } from "./motionTypes"
import { solidOf } from "./solid"

type Mechanism = ReturnType<typeof mechanism>

function check(m: Mechanism, mate: { id: string }, range: Partial<MotionInput>) {
  const model = physicsModelFromDocument(m.doc)
  const found = jointSweep(model, mate.id as never)
  if (!found.ok) throw new Error(found.reason)
  const run = motionCheck({
    doc: m.doc,
    model,
    sweep: found.sweep,
    from: 0,
    to: 0,
    step: 1,
    toleranceMm: 0.1,
    solid: (p: Part) => {
      const asset = m.doc.assets[p.assetId]
      // Its own box: the helper's asset ids repeat, so a cache by id would mix up mechanisms.
      return asset ? solidOf(new BoxGeometry(...asset.bboxMm.max.map((v) => 2 * v))) : null
    },
    obstacles: () => () => null,
    ...range,
  })
  let pauses = 0
  for (;;) {
    const step = run.next()
    if (step.done) return { ...step.value, pauses }
    expect(step.value).toBeGreaterThanOrEqual(0)
    expect(step.value).toBeLessThanOrEqual(1)
    pauses++
  }
}

/** A block on a slider along x, with a wall 20 mm in front of it. */
function slide() {
  const m = mechanism()
  const rail = m.box("Rail", [50, 1, 5], [0, -10, 0], { grounded: true })
  const block = m.box("Block", [5, 5, 5], [0, 0, 0])
  const wall = m.box("Wall", [1, 5, 5], [26, 0, 0], { grounded: true })
  const mate = m.mate(
    m.anchor(rail, [0, 0, 0], [1, 0, 0], [0, 1, 0]),
    m.anchor(block, [0, 0, 0], [1, 0, 0], [0, 1, 0]),
    "prismatic"
  )
  return { m, rail, block, wall, mate }
}

describe("motion check (PLAN 20.2)", () => {
  it("finds what the block hits, how deep, and how far it moves freely", () => {
    const { m, block, wall, mate } = slide()
    const r = check(m, mate, { from: -10, to: 30, step: 3 })
    expect(r.before).toEqual({ clashes: [], cables: [] })
    expect(r.moving).toEqual([block.id])
    // Its face is at x = 5, the wall's at 25: free to 20 (and the 0.1 mm of tolerance).
    expect(r.free.hitsMax).toBe(true)
    expect(r.free.max).toBeGreaterThan(20)
    expect(r.free.max).toBeLessThan(20.16)
    expect(r.free).toMatchObject({ min: -10, hitsMin: false })
    const at21 = r.samples.find((s) => Math.abs(s.q - 21) < 1e-9)
    expect(at21?.clashes).toHaveLength(1)
    expect(new Set([at21?.clashes[0]?.a, at21?.clashes[0]?.b])).toEqual(
      new Set([block.id, wall.id])
    )
    expect(at21?.clashes[0]?.depthMm).toBeCloseTo(1, 6)
    expect(r.samples.filter((s) => s.q < 20).every((s) => s.clashes.length === 0)).toBe(true)
    expect(r.pauses).toBeGreaterThan(r.samples.length)
  })

  it("leaves out joined parts modelled in each other, and says so", () => {
    const { m, mate, rail, block } = slide()
    m.doc.parts[rail.id] = { ...rail, pose: { ...rail.pose, positionMm: [0, -5.5, 0] } } // 0.5 mm in
    const r = check(m, mate, { from: -10, to: 10, step: 5 })
    expect(r.before.clashes).toEqual([])
    expect(r.fits).toHaveLength(1)
    expect(r.fits[0]?.depthMm).toBeCloseTo(0.5, 6)
    expect(r.samples.every((s) => s.clashes.length === 0)).toBe(true)
    expect(r.moving).toEqual([block.id])
  })

  it("counts any other overlap that was there before only once it grows", () => {
    const { m, mate, wall } = slide()
    m.doc.parts[wall.id] = { ...wall, pose: { ...wall.pose, positionMm: [5.5, 0, 0] } } // 0.5 mm in
    const r = check(m, mate, { from: -2, to: 2, step: 0.25 })
    expect(r.fits).toEqual([])
    expect(r.before.clashes[0]?.depthMm).toBeCloseTo(0.5, 6)
    expect(r.free).toMatchObject({ min: -2, hitsMin: false, hitsMax: true })
    expect(r.free.max).toBeGreaterThan(0.09)
    expect(r.free.max).toBeLessThan(0.11)
  })

  it("checks a hinge's own two parts, contacts off or not", () => {
    const m = mechanism()
    const base = m.box("Base", [5, 5, 5], [0, 0, 0], { grounded: true })
    const lid = m.box("Lid", [5, 5, 5], [0, 10, 0])
    const hinge = m.mate(m.anchor(base, [5, 5, 0]), m.anchor(lid, [5, 5, 0]), "revolute")
    expect(hinge.contactsEnabled).toBe(false)
    const r = check(m, hinge, { from: -1, to: 1, step: 0.25 })
    // It opens one way and closes into the base the other way at once.
    expect([r.free.hitsMin, r.free.hitsMax].filter(Boolean)).toHaveLength(1)
    expect(Math.min(-r.free.min, r.free.max)).toBeLessThan(0.02)
  })

  it("leaves out parts that collide with nothing", () => {
    const { m, wall, mate } = slide()
    m.doc.parts[wall.id] = { ...wall, collider: "none" }
    expect(check(m, mate, { to: 30, step: 3 }).free.hitsMax).toBe(false)
  })

  it("lays the cables again on the way: this one becomes too short", () => {
    const { m, rail, block, mate } = slide()
    const ends = [
      m.anchor(rail, [-20, -9, 0], [0, 1, 0]).id,
      m.anchor(block, [-5, 0, 0], [-1, 0, 0], [0, 1, 0]).id,
    ] as const
    const cable: Connector = {
      id: newId<ConnectorId>(),
      name: "Lead",
      materialId: null,
      visible: true,
      kind: "cable",
      ends: [...ends],
      via: [],
      lengthMm: 24,
      outerMm: 1,
      conductors: 1,
      pitchMm: 12,
      slack: "arc",
      leadMm: 2,
    }
    m.doc.connectors[cable.id] = cable
    const r = check(m, mate, { from: 0, to: 15, step: 5 })
    const short = r.samples.map((s) => s.cables.some((c) => c.issue.kind === "short"))
    expect([short[0], short.at(-1)]).toEqual([false, true])
  })

  it("takes a four-bar linkage along, and says where it goes no further (PLAN 21.1)", () => {
    const m = mechanism()
    const base = m.box("Base", [60, 2, 2], [35, -40, 0], { grounded: true })
    const crank = m.box("Crank", [2, 10, 2], [0, 10, 0])
    const coupler = m.box("Coupler", [30, 2, 2], [30, 20, 6])
    const rocker = m.box("Rocker", [2, 10, 2], [60, 10, 0])
    const pin = (a: Part, b: Part, x: number, y: number) => {
      const spot = (p: Part) => m.anchor(p, [x, y, 0], [0, 0, 1], [1, 0, 0])
      return m.mate(spot(a), spot(b), "revolute")
    }
    const drive = pin(base, crank, 0, 0)
    pin(crank, coupler, 0, 20)
    pin(coupler, rocker, 60, 20)
    pin(base, rocker, 60, 0)
    // In the way of the coupler only, which swings on a circle of 20 mm.
    m.box("Post", [1, 1, 20], [30, 5, 0], { grounded: true })
    const r = check(m, drive, { from: -2, to: 2, step: 0.1 })
    expect(new Set(r.moving)).toEqual(new Set([crank.id, coupler.id, rocker.id]))
    expect(r.ends).toEqual({ min: null, max: null })
    // Its underside, 2 mm below the pins, comes down to the post's top at 6: 20·cos q = 8.
    expect(r.free.max).toBeCloseTo(Math.acos(8 / 20), 1)
    expect(r.free.min).toBeCloseTo(-Math.acos(8 / 20), 1)
  })
})
