// @vitest-environment node
import { BufferAttribute, BufferGeometry } from "three"
import { describe, expect, it } from "vitest"
import { stepTexts } from "@/core/assembly/order/orderText"
import { prepareGenerated } from "@/core/generators/prepare"
import { findGenerator } from "@/core/generators/registry"
import { assetFromPrepared } from "@/core/library/assetRecords"
import { definitionOf } from "@/core/library/definition"
import { instantiateComponent } from "@/core/library/instantiate"
import type { GeneratorParams, Pose, Vec3 } from "@/core/schema"
import { solidOf, type Solid } from "@/features/motion/solid"
import { createDocumentStore } from "@/store/document/documentStore"
import { orderWork, sameParts } from "./orderService"

const DOWNWARD: Pose["quaternion"] = [1, 0, 0, 0] // half a turn about X

/** A document of library parts, with their meshes as the asset cache would hold them. */
function bench() {
  const store = createDocumentStore()
  const solids = new Map<string, Solid>()
  const add = async (
    id: string,
    params: GeneratorParams,
    name: string,
    positionMm: Vec3,
    quaternion: Pose["quaternion"] = [0, 0, 0, 1]
  ) => {
    const gen = findGenerator(id, 1)
    if (!gen) throw new Error(`no generator ${id}`)
    const { manifest, assets, output } = await prepareGenerated(gen, params)
    for (const [key, a] of Object.entries(assets)) {
      const mesh = output.bodies[key]?.mesh
      if (!mesh) throw new Error(`no body ${key}`)
      const g = new BufferGeometry()
      g.setAttribute("position", new BufferAttribute(new Float32Array(mesh.positions), 3))
      g.setIndex(new BufferAttribute(new Uint32Array(mesh.indices), 1))
      g.translate(-a.offsetMm[0], -a.offsetMm[1], -a.offsetMm[2])
      const solid = solidOf(g)
      if (solid) solids.set(a.id, solid)
    }
    const { batch, group } = instantiateComponent(store.getState().doc, {
      def: await definitionOf(manifest, "generator"),
      assets: Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, assetFromPrepared(a)])),
      pose: { positionMm, quaternion },
    })
    for (const g of batch.groups ?? []) if (g.id === group) g.name = name
    store.getState().insertEntities(batch)
  }
  const work = (toolMm: number) => {
    const run = orderWork(store.getState().doc, toolMm, (p) => solids.get(p.assetId) ?? null)
    for (;;) {
      const s = run.next()
      if (s.done) return s.value
    }
  }
  return { store, add, work }
}

describe("order of a bolted joint (PLAN 22.2, 22.4)", () => {
  it("screw, sleeve and nut under a shelf: the order, and the room for each tool", async () => {
    const { store, add, work } = bench()
    const box = (widthMm: number, heightMm: number, depthMm: number) => ({ widthMm, heightMm, depthMm }) // prettier-ignore
    // The shelf's underside is 60 mm over the joint; a wall stands 5 mm beside the nut's axis.
    await add("primitive.box", box(80, 5, 80), "Shelf", [0, 62.5, 0])
    await add("primitive.box", box(4, 40, 40), "Wall", [7, -30, 0])
    await add("stock.tube", { outerMm: 9, innerMm: 3.4, lengthMm: 6, material: "steel" }, "Sleeve", [0, -6, 0]) // prettier-ignore
    await add("fastener.screw", { size: "M3", lengthMm: 10, head: "socket" }, "Screw", [0, -10, 0])
    await add("fastener.nut", { size: "M3" }, "Nut", [0, -6, 0], DOWNWARD)

    const long = work(100)
    const name = (id: string) => long.units.find((u) => u.id === id)?.name ?? "?"
    expect(long.plan.stuck).toEqual([])
    expect(long.plan.base.map(name)).toEqual(["Shelf"])
    const order = long.plan.steps.map((s) => s.moves.map(name).join("+"))
    expect(order.indexOf("Screw")).toBeLessThan(order.indexOf("Sleeve"))
    expect(order.indexOf("Sleeve")).toBeLessThan(order.indexOf("Nut"))
    expect(stepTexts(long.plan, name).find((t) => t.startsWith("Nut"))).toMatch(/from below$/)

    const room = (run: ReturnType<typeof work>, of: string) =>
      run.tools.find((t) => name(t.unit) === of)
    // A 100 mm key meets the shelf; a 40 mm one has all the room there is.
    expect(room(long, "Screw")).toMatchObject({ tool: "in", clearMm: 0 })
    expect(room(long, "Screw")?.headMm).toBeCloseTo(5.5, 1) // ISO 4762, M3
    const short = work(40)
    expect(room(short, "Screw")?.clearMm).toBe(Infinity)
    // Over the nut, the wall leaves 2 × 5 mm. The end of the screw goes up into the socket.
    const nut = room(short, "Nut")
    expect(nut?.tool).toBe("over")
    expect(nut?.headMm).toBeCloseTo(5.5 / Math.cos(Math.PI / 6), 1)
    const wallIn = short.plan.steps.findIndex((s) => s.moves.map(name).includes("Wall"))
    const nutIn = short.plan.steps.findIndex((s) => s.moves.map(name).includes("Nut"))
    expect(nut?.clearMm).toBeCloseTo(wallIn < nutIn ? 10 : Infinity, 3)

    // What it holds for: the same parts where they stand, whatever the schematic does.
    const { doc } = store.getState()
    expect(sameParts(doc, { ...doc, simulation: { ...doc.simulation } })).toBe(true)
    expect(sameParts(doc, { ...doc, parts: { ...doc.parts } })).toBe(false)
  })
})
