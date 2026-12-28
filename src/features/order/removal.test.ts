// @vitest-environment node
import { BufferAttribute, BufferGeometry, Matrix4 } from "three"
import { describe, expect, it } from "vitest"
import type { AssemblyUnit } from "@/core/assembly/order/units"
import { circleAt, rectangle, type Outline } from "@/core/generators/mesh/outline"
import { plate } from "@/core/print/testing"
import type { Vec3 } from "@/core/schema"
import { solidOf } from "@/features/motion/solid"
import { removalQueries } from "./removal"
import type { PlacedSolid } from "./surfacePieces"

const UP: Vec3 = [0, 1, 0]
const DOWN: Vec3 = [0, -1, 0]
const SIDE: Vec3 = [1, 0, 0]
const away = (out: Vec3) => ({ out, mm: Infinity })
const unit = (id: string): AssemblyUnit => ({ id, name: id, parts: [], grounded: false, directions: [], joined: [] }) // prettier-ignore

/** A plate with its middle at `at`. */
async function solid(outer: Outline, holes: Outline[], height: number, at: Vec3) {
  const { mesh } = await plate(outer, holes, height)
  const g = new BufferGeometry()
  g.setAttribute("position", new BufferAttribute(mesh.positions, 3))
  g.setIndex(new BufferAttribute(mesh.indices, 1))
  const s = solidOf(g)
  if (!s) throw new Error("no mesh")
  return { solid: s, world: new Matrix4().makeTranslation(...at) } satisfies PlacedSolid
}
const round = (r: number): Outline => circleAt([0, 0], r, 48)

describe("ways out (PLAN 22.2)", () => {
  it("a screw leaves its hole head first; the plate under the head holds the other way", async () => {
    const { blocks, pairs } = removalQueries(
      new Map([
        ["plate", [await solid(rectangle(30, 30), [round(1.7)], 5, [0, 0, 0])]],
        [
          "screw",
          [
            await solid(round(1.5), [], 10, [0, -2.5, 0]),
            await solid(round(2.75), [], 3, [0, 4, 0]), // its head, seated on the plate
          ],
        ],
      ])
    )
    const [plateUnit, screw] = [unit("plate"), unit("screw")]
    expect(blocks(screw, plateUnit, away(UP))).toBe(false)
    expect(blocks(screw, plateUnit, away(DOWN))).toBe(true)
    expect(blocks(screw, plateUnit, away(SIDE))).toBe(true)
    expect(blocks(plateUnit, screw, away(UP))).toBe(true)
    expect(blocks(plateUnit, screw, away(DOWN))).toBe(false)
    expect(pairs()).toEqual([])
  })

  it("blocks standing flush slide past each other", async () => {
    const { blocks } = removalQueries(
      new Map([
        ["a", [await solid(rectangle(10, 10), [], 10, [0, 0, 0])]],
        ["b", [await solid(rectangle(10, 10), [], 10, [10, 0, 0])]],
      ])
    )
    expect(blocks(unit("a"), unit("b"), away(UP))).toBe(false)
    expect(blocks(unit("a"), unit("b"), away(DOWN))).toBe(false)
    expect(blocks(unit("a"), unit("b"), away(SIDE))).toBe(true)
    expect(blocks(unit("b"), unit("a"), away(SIDE))).toBe(false)
  })

  it("through a panel drawn without its hole, along the mate, the emptier way is free", async () => {
    const { blocks, pairs } = removalQueries(
      new Map([
        ["panel", [await solid(rectangle(60, 60), [], 2, [0, 0, 0])]],
        [
          "pot",
          [await solid(round(3), [], 20, [0, 5, 0]), await solid(round(8), [], 8, [0, -9, 0])],
        ],
      ])
    )
    const pot = { ...unit("pot"), joined: [{ to: "panel", axis: UP }] }
    expect(blocks(pot, unit("panel"), away(DOWN))).toBe(false)
    expect(blocks(pot, unit("panel"), away(SIDE))).toBe(true)
    expect(blocks(unit("pot"), unit("panel"), away(UP))).toBe(true)
    expect(pairs()).toEqual([["panel", "pot"]])
  })
})
