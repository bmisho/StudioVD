import { expect, it } from "vitest"
import { instantiateComponent } from "@/core/library/instantiate"
import { at, generated } from "@/core/library/testing/generatedComponent"
import { createDocumentStore } from "@/store/document/documentStore"
import { fastenerTools } from "@/core/assembly/order/fasteners"
import { assemblyUnits } from "@/core/assembly/order/units"

it("a bearing is bought whole; a hidden part is left out; a screw knows its tool", async () => {
  const store = createDocumentStore()
  const insert = async (id: string, params: Record<string, string | number>) => {
    const ready = await generated(id, params)
    const placed = instantiateComponent(store.getState().doc, { ...ready, pose: at(0, 0, 0) })
    store.getState().insertEntities(placed.batch)
  }
  await insert("bearing.deepGroove", { boreMm: 8, outerMm: 22, widthMm: 7, seal: "ZZ" })
  await insert("fastener.screw", { size: "M6", lengthMm: 20, head: "hex" })
  const { doc } = store.getState()
  const units = assemblyUnits(doc)
  expect(units.map((u) => u.parts.length)).toEqual([2, 1])
  expect(units[0]?.joined).toEqual([]) // its own mates join nothing else
  expect(units[0]?.directions).toHaveLength(6)
  const [tool] = fastenerTools(doc)
  // A hex head has its spanner round it, from the seat up.
  expect(tool).toMatchObject({ tool: "over", at: [0, 20, 0], axis: [0, 1, 0] })
  const screw = units[1]?.parts[0]
  const parts = Object.fromEntries(
    Object.entries(doc.parts).map(([id, p]) => [id, id === screw ? { ...p, visible: false } : p])
  )
  expect(assemblyUnits({ ...doc, parts })).toHaveLength(1)
  expect(fastenerTools({ ...doc, parts })).toEqual([])
})
