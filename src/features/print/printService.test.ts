// @vitest-environment node
import { BufferAttribute, BufferGeometry } from "three"
import { MeshBVH, type MeshBVHOptions } from "three-mesh-bvh"
import { expect, it } from "vitest"
import { circleAt, rectangle } from "@/core/generators/mesh/outline"
import { plate } from "@/core/print/testing"
import { printCheck, type PrintSettings } from "./printService"

const SETTINGS: PrintSettings = {
  process: "fdm",
  up: null,
  minWallMm: 1,
  printer: { widthMm: 220, depthMm: 220, heightMm: 250 },
}

it("puts the whole answer together for a plate with two holes (PLAN 21.6)", async () => {
  // The small hole is 0.5 mm from the plate's side.
  const holes = [circleAt([0, 0], 1.7, 48), circleAt([-18.7, 0], 0.8, 32)]
  const { mesh, faces } = await plate(rectangle(40, 20), holes, 4)
  const geometry = new BufferGeometry()
  geometry.setAttribute("position", new BufferAttribute(mesh.positions, 3))
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  // As the asset worker builds it: the triangles keep the order the faces name.
  const options: MeshBVHOptions & { indirect: boolean } = { indirect: true }
  geometry.boundsTree = new MeshBVH(geometry, options)
  const run = (settings: Partial<PrintSettings> = {}) => {
    const work = printCheck({ geometry, faces }, { ...SETTINGS, ...settings })
    for (;;) {
      const step = work.next()
      if (step.done) return { ...step.value.found, marks: step.value.marks }
    }
  }
  const flat = run()
  expect(flat).toMatchObject({ best: true, fit: { fits: true, turnedDeg: 0 } })
  expect(["y+", "y-"]).toContain(flat.up)
  expect(flat.supportMm2).toBe(0)
  expect(flat.arrowAt.map(Math.abs)).toEqual([20, 2, 10].map((v) => expect.closeTo(v, 4) as number))
  expect(flat.thinnestMm).toBeCloseTo(0.5, 1)
  expect(flat.holes).toEqual([
    expect.objectContaining({ count: 1, tooSmall: true }),
    {
      diameterMm: expect.closeTo(3.4, 4) as number,
      count: 1,
      tooSmall: false,
      suits: ["lets M3 through"],
    },
  ])
  expect(flat.marks.holes.length).toBe(9 * 2 * 32)
  // On its edge the roofs of the holes hang: 90° of each, by the 45° rule.
  const edge = run({ up: "z+" })
  expect(edge.best).toBe(false)
  expect(edge.supportMm2).toBeGreaterThan(0.8 * (Math.PI / 2) * (1.7 + 0.8) * 4)
  expect(edge.supportMm2).toBeLessThan(1.2 * (Math.PI / 2) * (1.7 + 0.8) * 4)
  expect(run({ printer: { widthMm: 30, depthMm: 30, heightMm: 30 } }).fit.fits).toBe(false)
})
