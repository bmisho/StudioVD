// @vitest-environment node
import { BufferAttribute, BufferGeometry } from "three"
import { describe, expect, it } from "vitest"
import { polygon, rectangle } from "@/core/generators/mesh/outline"
import type { MeshData } from "@/core/geometry/meshData"
import { plate } from "@/core/print/testing"
import { solidOf } from "@/features/motion/solid"
import { thinWalls } from "./thinWalls"

function thin(mesh: MeshData, limit: number) {
  const g = new BufferGeometry()
  g.setAttribute("position", new BufferAttribute(mesh.positions, 3))
  g.setIndex(new BufferAttribute(mesh.indices, 1))
  const s = solidOf(g)
  if (!s) throw new Error("no mesh")
  const run = thinWalls(s, limit)
  for (;;) {
    const step = run.next()
    if (step.done) return step.value
  }
}

describe("thin walls (PLAN 21.4)", () => {
  it("measures a plate, both sides of it", async () => {
    const { mesh } = await plate(rectangle(30, 20), [], 0.8)
    const r = thin(mesh, 1)
    expect(r.thinnestMm).toBeCloseTo(0.8, 3)
    expect(r.areaMm2).toBeCloseTo(2 * 30 * 20, 0)
    expect(r.positions.length % 9).toBe(0)
    expect(thin(mesh, 0.8).thinnestMm).toBeNull() // at the limit is enough
  })

  it("finds the thin web beside a pocket in a thick part, and only there", async () => {
    // 20 × 20 × 10 with a window 0.6 mm from one side.
    const { mesh } = await plate(rectangle(20, 20), [rectangle(10, 10, 4.4, 0)], 10)
    const r = thin(mesh, 1)
    expect(r.thinnestMm).toBeCloseTo(0.6, 3)
    // The web is 10 long and 10 high; pieces at its ends may fall either way.
    expect(r.areaMm2).toBeGreaterThan(190)
    expect(r.areaMm2).toBeLessThan(210)
    for (let i = 0; i < r.positions.length; i += 3) expect(r.positions[i]).toBeGreaterThan(9)
  })

  it("does not call a sharp edge a wall", async () => {
    const wedge = await plate(polygon([[0, 0], [20, 0], [0, 20]]), [], 10) // prettier-ignore
    expect(thin(wedge.mesh, 1).thinnestMm).toBeNull()
  })
})
