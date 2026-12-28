import { beforeEach, describe, expect, it } from "vitest"
import { openSceneBytes, serializeScene } from "@/core/schema/openScene"
import { applyTemplate, draftOf, removePin, renamePin, starterChip } from "@/core/sim/chip/draft"
import { settled } from "@/core/sim/chip/draftCheck"
import { resetStores } from "@/test/resetStores"
import { documentHistory } from "./history"
import { useDocumentStore } from "./documentStore"

const s = () => useDocumentStore.getState()
const at = { x: 0, y: 0 }

/** A chip with a resistor from VCC and one from OUT, both to IN's right. */
function placed() {
  const made = s().createChip(starterChip(), at)
  if ("refused" in made) throw new Error(made.refused)
  const r = s().addBlock("electrical.resistor@1", { x: 400, y: 0 })
  if (!r) throw new Error("no resistor")
  s().connectPorts({ node: made.node, port: "OUT" }, { node: r, port: "a" })
  s().connectPorts({ node: made.node, port: "VCC" }, { node: r, port: "b" })
  const id = s().doc.schematic.nodes[made.node]?.blockDefId
  const def = id && s().doc.schematic.blockDefs[id]
  if (!def?.chip) throw new Error("no chip")
  return { node: made.node, id: def.id, draft: draftOf({ ...def, chip: def.chip }) }
}
const chipPorts = (node: string) =>
  Object.values(s().doc.schematic.edges).map((e) =>
    e.source === node ? e.sourcePort : e.targetPort
  )

describe("chips in the document (PLAN 17.8)", () => {
  beforeEach(resetStores)

  it("creates a chip in one undo entry, and refuses one that is not valid", () => {
    const bad = s().createChip(removePin(starterChip(), "GND"), at)
    expect(bad).toEqual({ refused: expect.stringMatching(/one ground/) as string })
    expect(Object.keys(s().doc.schematic.nodes)).toHaveLength(0)
    s().createChip(starterChip(), at)
    documentHistory.undo()
    expect(s().doc.schematic).toEqual({ nodes: {}, edges: {}, blockDefs: {} })
  })

  it("wires follow renamed pins, even swapped ones, and go with removed ones", () => {
    const { node, id, draft } = placed()
    const swapped = renamePin(renamePin(renamePin(draft, "OUT", "X"), "VCC", "OUT"), "X", "VCC")
    expect(s().updateChip(id, settled(swapped).draft)).toBeNull()
    expect(chipPorts(node).sort()).toEqual(["OUT", "VCC"])
    const r = Object.values(s().doc.schematic.edges)
    const other = r.find((e) => [e.sourcePort, e.targetPort].includes("a"))
    expect([other?.sourcePort, other?.targetPort]).toContain("VCC")
    documentHistory.undo()
    const gone = settled(applyTemplate(removePin(draft, "OUT"), "onDelay")).draft
    expect(s().updateChip(id, removePin(gone, "OUT"))).toBeNull()
    expect(chipPorts(node)).toEqual(["VCC"])
  })

  it("saves and opens again as it was", () => {
    placed()
    const saved = serializeScene(s().doc, "0.3.0")
    if (!saved.ok) throw new Error("not saved")
    const opened = openSceneBytes(new TextEncoder().encode(saved.json), "0.3.0")
    expect(opened.ok && opened.document.schematic).toEqual(s().doc.schematic)
  })
})
