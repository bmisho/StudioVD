import { describe, expect, it } from "vitest"
import { boxMesh } from "@/core/geometry/box"
import type { Vec3 } from "@/core/schema"
import { explosion, placesAt } from "./explode"
import { listed, stepTexts, wayText } from "./orderText"
import { assemblyPlan, type AssemblyPlan, type PlanQueries } from "./plan"
import { clearRadius } from "./toolAccess"
import type { AssemblyUnit } from "./units"

const UP: Vec3 = [0, 1, 0]
const DOWN: Vec3 = [0, -1, 0]
const RIGHT: Vec3 = [1, 0, 0]
const away = (out: Vec3) => ({ out, mm: Infinity })
const unit = (id: string, grounded = false): AssemblyUnit => ({
  id,
  name: id,
  parts: [],
  grounded,
  directions: [UP, DOWN, RIGHT],
  joined: [],
})
function run(units: AssemblyUnit[], sizes: Record<string, number>, held: string[]): AssemblyPlan {
  const name = (d: Vec3) => (d === UP ? "up" : d === DOWN ? "down" : "right")
  // "a<b up": b is in a's way when a goes up.
  // "after" is said of a second leg.
  const blocks: PlanQueries["blocks"] = (a, b, { out, mm }, from) =>
    held.includes(`${a.id}<${b.id} ${name(out)}${from ? " after" : mm < Infinity ? " a bit" : ""}`)
  const travel = (_u: AssemblyUnit, _o: readonly AssemblyUnit[], d: Vec3) => (d === UP ? 1 : 2)
  const work = assemblyPlan(units, {
    size: (u) => sizes[u.id] ?? 0,
    depth: () => 7,
    travel,
    blocks,
  })
  for (;;) {
    const s = work.next()
    if (s.done) return s.value
  }
}

describe("assembly order (PLAN 22.2)", () => {
  it("a screw goes in after the lid it holds, which goes on after what is inside", () => {
    const all = [unit("box", true), unit("board"), unit("lid"), unit("screw")]
    const held = ["board", "lid", "screw"].flatMap((u) => [`${u}<box down`, `${u}<box right`])
    const plan = run(all, { box: 100, board: 30, lid: 50, screw: 1 }, [
      ...held,
      "board<lid up",
      "lid<screw up",
    ])
    expect(plan.base).toEqual(["box"])
    expect(plan.stuck).toEqual([])
    expect(plan.steps).toEqual([
      { moves: ["board"], legs: [away(UP)], onto: ["box"] },
      {
        moves: ["lid"],
        legs: [away(UP)],
        onto: expect.arrayContaining(["box", "board"]) as string[],
      },
      {
        moves: ["screw"],
        legs: [away(UP)],
        onto: expect.arrayContaining(["box", "board", "lid"]) as string[],
      },
    ])
  })

  it("puts together apart what only comes out together", () => {
    // A clip and a plate hold each other every way but sideways, where the box holds the clip.
    const all = [unit("box", true), unit("plate"), unit("clip")]
    const plan = run(all, { box: 100, plate: 10, clip: 2 }, [
      "plate<box down",
      "clip<box down",
      "plate<box right",
      "clip<box right",
      "plate<clip up",
      "clip<plate up",
    ])
    expect(plan.stuck).toEqual([])
    expect(plan.steps).toEqual([
      { moves: ["clip"], legs: [away(DOWN)], onto: ["plate"] },
      { moves: ["clip", "plate"], legs: [away(UP)], onto: ["box"] },
    ])
  })

  it("says what holds a unit that cannot come out", () => {
    const all = [unit("box", true), unit("ball"), unit("free")]
    const plan = run(all, { box: 9, ball: 1, free: 2 }, [
      "ball<box up",
      "ball<box down",
      "ball<box right",
    ])
    expect(plan.steps.map((s) => s.moves)).toEqual([["free"]])
    expect(plan.stuck).toEqual([{ unit: "ball", by: ["box"] }])
  })
})

it("a jack in a wall comes out of its hole first, then away", () => {
  const jack = { ...unit("jack"), joined: [{ to: "box", axis: RIGHT }] }
  const plan = run([unit("box", true), jack], { box: 9, jack: 1 }, [
    ...["up", "down", "right", "down after", "right after"].map((d) => `jack<box ${d}`),
  ])
  expect(plan.stuck).toEqual([])
  expect(plan.steps).toEqual([
    { moves: ["jack"], legs: [{ out: RIGHT, mm: 7 }, away(UP)], onto: ["box"] },
  ])
  expect(stepTexts(plan, (id) => id)).toEqual(["jack, from above, then to the left"])
})

it("a pair that comes out together but not apart is stuck in itself", () => {
  const plan = run([unit("box", true), unit("ring"), unit("rod")], { box: 9, ring: 1, rod: 2 }, [
    ...["up", "down", "right"].flatMap((d) => [`ring<rod ${d}`, `rod<ring ${d}`]),
  ])
  expect(plan.steps).toEqual([{ moves: ["ring", "rod"], legs: [away(UP)], onto: ["box"] }])
  expect(plan.stuck).toEqual([{ unit: "ring", by: ["rod"] }])
})

describe("exploded view (PLAN 22.3)", () => {
  const box = (y0: number, y1: number, x = 0) => ({
    min: [x - 5, y0, -5] as Vec3,
    max: [x + 5, y1, 5] as Vec3,
  })
  const plan: AssemblyPlan = {
    base: ["base"],
    stuck: [],
    steps: [
      { moves: ["mid"], legs: [away(UP)], onto: ["base"] },
      { moves: ["top"], legs: [away(UP)], onto: ["base", "mid"] },
      { moves: ["side"], legs: [away(UP)], onto: ["base", "mid", "top"] },
    ],
  }
  const boxes = new Map([
    ["base", box(0, 10)],
    ["mid", box(8, 12)],
    ["top", box(12, 16)],
    ["side", box(0, 4, 50)],
  ])
  it("stands units apart along their way out, each past the one before", () => {
    const { offsets, travels } = explosion(plan, boxes)
    expect(offsets.get("base")).toEqual([0, 0, 0])
    expect(offsets.get("mid")?.[1]).toBeCloseTo(3) // 2 deep, and a quarter of its 4
    expect(offsets.get("top")?.[1]).toBeCloseTo(4) // mid now ends at 15
    expect(offsets.get("side")?.[1]).toBeCloseTo(1) // nothing above it
    expect(travels[1]?.[0]?.mm).toBeCloseTo(1) // where mid belongs, nothing is in the way
    const places = placesAt(plan, travels, 0, 0.5)
    expect([...places.keys()].sort()).toEqual(["base", "mid"])
    expect(places.get("mid")?.[1]).toBeCloseTo(1.5)
    expect(wayText([away([0.7, 0.7, 0])])).toBe("at an angle")
    expect(listed(["Nut", "Lid", "Nut"])).toBe("2 × Nut and Lid")
  })
})

describe("room for a tool (PLAN 22.4)", () => {
  const loose = (size: Vec3, at: Vec3) => {
    const m = boxMesh(...size)
    return Float64Array.from([...m.indices].flatMap((v) => [0, 1, 2].map((k) => (m.positions[3 * v + k] ?? 0) + at[k as 0 | 1 | 2]))) // prettier-ignore
  }
  const room = (t: Float64Array, length = 50) =>
    clearRadius(t, [0, 0, 0], UP, length, [
      [1, 0, 0],
      [0, 0, 1],
    ])
  it("is the distance to the nearest thing beside the line, over the tool's length", () => {
    expect(room(loose([10, 40, 10], [12, 20, 0]))).toBeCloseTo(7, 5)
    expect(room(loose([10, 40, 10], [12, 20, 20]))).toBeCloseTo(Math.hypot(7, 15), 5)
    expect(room(loose([100, 5, 100], [0, 30, 0]))).toBe(0) // a shelf right above
    expect(room(loose([100, 5, 100], [0, 60, 0]))).toBe(Infinity) // past the tool's end
    expect(room(loose([100, 5, 100], [0, -2.5, 0]))).toBe(Infinity) // what it stands on
  })
})
