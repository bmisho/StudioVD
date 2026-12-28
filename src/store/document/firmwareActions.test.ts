import { describe, expect, it } from "vitest"
import { openSceneBytes, serializeScene, type NodeId } from "@/core/schema"
import { createDocumentStore } from "./documentStore"

const at = { x: 0, y: 0 }
const firmware = { name: "blink.ino.hex", flash: "DJRdAA==" }

function setup(model = "mcu.arduinoUno@1") {
  const store = createDocumentStore()
  const s = () => store.getState()
  const add = (key: string): NodeId => {
    const id = s().addBlock(key, at)
    if (!id) throw new Error(`no ${key}`)
    return id
  }
  const node = add(model)
  const def = s().doc.schematic.nodes[node]?.blockDefId
  if (!def) throw new Error("no definition")
  const port = (key: string) => s().doc.schematic.blockDefs[def]?.ports.find((p) => p.key === key)
  return { store, s, add, node, def, port }
}

describe("a board's compiled program (PLAN 25.4)", () => {
  it("is part of the project: saved, opened, undone", () => {
    const { store, s, def } = setup()
    expect(s().setFirmware(def, firmware)).toBeNull()
    s().setPinRole(def, "D2", "circuit")
    const saved = serializeScene(s().doc, "0.1.0")
    if (!saved.ok) throw new Error(JSON.stringify(saved))
    const opened = openSceneBytes(new TextEncoder().encode(saved.json), "0.1.0")
    expect(opened.ok && opened.document.schematic.blockDefs[def]).toEqual(
      s().doc.schematic.blockDefs[def]
    )
    store.temporal.getState().undo(2)
    expect(s().doc.schematic.blockDefs[def]?.firmware).toBeUndefined()
  })

  it("puts a pin in the circuit and back, dropping only that pin's wires", () => {
    const { s, add, node, def, port } = setup()
    const [servo, res] = [add("electromech.servo@1"), add("electrical.resistor@1")]
    s().connectPorts({ node, port: "D9" }, { node: servo, port: "command" })
    s().setPinRole(def, "D13", "circuit")
    expect(port("D13")?.domain).toBe("data") // without a program its pins are signals
    s().setFirmware(def, firmware)
    s().setPinRole(def, "D13", "circuit")
    expect(port("D13")).toMatchObject({ domain: "electrical", direction: "terminal" })
    expect(s().connectPorts({ node, port: "D13" }, { node: res, port: "a" })).toHaveLength(36)
    expect(Object.keys(s().doc.schematic.edges)).toHaveLength(2)
    s().setPinRole(def, "D9", "circuit")
    expect(Object.values(s().doc.schematic.edges).map((e) => e.sourcePort)).toEqual(["D13"])
    s().setPinRole(def, "gnd", "signal")
    expect(port("gnd")?.domain).toBe("electrical")
    s().setFirmware(def, null)
    expect(port("D13")?.domain).toBe("data")
    expect(s().doc.schematic.edges).toEqual({})
  })

  it("is refused where it cannot run", () => {
    const { s, def } = setup("mcu.pico@1")
    expect(s().setFirmware(def, firmware)).toMatch(/Uno or Nano/)
    const uno = setup()
    expect(uno.s().setFirmware(uno.def, { name: "x", flash: "not base64" })).not.toBeNull()
    expect(uno.s().doc.schematic.blockDefs[uno.def]?.firmware).toBeUndefined()
  })
})
