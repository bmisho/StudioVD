// @vitest-environment node
import { BoxGeometry, Matrix4, type BufferGeometry } from "three"
import { describe, expect, it } from "vitest"
import type { PartId, Vec3 } from "@/core/schema"
import { solidOf } from "@/features/motion/solid"
import type { PlacedSolid } from "@/features/order/surfacePieces"
import { enclosing } from "./enclosing"
import { outsideOf } from "./outside"

function placed(g: BufferGeometry, at: Vec3 = [0, 0, 0]): PlacedSolid {
  const solid = solidOf(g)
  if (!solid) throw new Error("no mesh")
  return { solid, world: new Matrix4().makeTranslation(...at) }
}
const slab = (w: number, h: number, d: number, at: Vec3) => placed(new BoxGeometry(w, h, d), at)

/** A box of six walls, 100 mm wide, without the walls named. */
function walls(...without: string[]): Map<PartId, PlacedSolid> {
  const all: [string, PlacedSolid][] = [
    ["floor", slab(100, 2, 100, [0, -50, 0])],
    ["lid", slab(100, 2, 100, [0, 50, 0])],
    ["left", slab(2, 100, 100, [-50, 0, 0])],
    ["right", slab(2, 100, 100, [50, 0, 0])],
    ["front", slab(100, 100, 2, [0, 0, 50])],
    ["back", slab(100, 100, 2, [0, 0, -50])],
  ]
  return new Map(all.filter(([id]) => !without.includes(id)) as [PartId, PlacedSolid][])
}

describe("what cools, and what encloses (PLAN 23.2, 23.3)", () => {
  it("the outside is the convex hull: two boxes far apart count what is between", () => {
    const one = outsideOf([slab(20, 10, 30, [0, 0, 0])], 0.9)
    expect(one?.areaM2).toBeCloseTo(2 * (200 + 300 + 600) * 1e-6, 9)
    expect(one?.heightM).toBeCloseTo(0.01, 9)
    const two = outsideOf([slab(10, 10, 10, [0, 0, 0]), slab(10, 10, 10, [30, 0, 0])], 0.9)
    expect(two?.areaM2).toBeCloseTo((2 * 100 + 4 * 400) * 1e-6, 9)
    expect(outsideOf([], 0.9)).toBeNull()
  })

  it("a part is in a box when walls stand every way it looks", () => {
    const part = [slab(10, 10, 10, [0, 0, 0])]
    expect(enclosing(part, walls())).toHaveLength(6)
    expect(enclosing(part, walls("lid"))).toBeNull() // a sixth of the view is open
    expect(enclosing(part, new Map())).toBeNull()
    // Long, and halfway out through the lid: it still heats the air inside.
    const poking = [slab(8, 90, 8, [0, 30, 0])]
    expect(enclosing(poking, walls())).toHaveLength(6)
    // A knob on the lid hides much of it, and is no wall.
    const knobbed = walls().set("knob" as PartId, slab(30, 20, 30, [0, 85, 0]))
    expect(enclosing(poking, knobbed)).not.toContain("knob")
    // What stands beside it inside is no wall.
    const with_ = walls().set("neighbour" as PartId, slab(20, 60, 60, [25, 0, 0]))
    expect(enclosing(part, with_)).not.toContain("neighbour")
  })
})
