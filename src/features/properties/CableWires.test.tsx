import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { createTestRig } from "@/core/scene/testRig"
import type { ConnectorId, EdgeId, NodeId } from "@/core/schema"
import { simulate } from "@/core/sim/engine/simulate"
import { solverDocument } from "@/features/simulation/solverDocument"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { resetStores } from "@/test/resetStores"
import { CableBend } from "./CableBend"
import { CableWires } from "./CableWires"
import { WireProperties } from "./WireProperties"

/** A 10 m, 24 AWG cable that carries the wire from a 9 V supply to a 9 Ω load. */
function setup() {
  const rig = createTestRig()
  const s = useDocumentStore.getState()
  s.insertEntities(rig)
  const [a, b] = rig.anchors
  if (!a || !b) throw new Error("rig incomplete")
  const id = s.addConnector("cable", [a.id, b.id]) as ConnectorId
  s.updateConnector(id, { lengthMm: 10_000 })
  s.setCableRating(id, "awg", 24)
  const add = (model: string) => s.addBlock(model, { x: 0, y: 0 }) as NodeId
  const [supply, load, ground] = [
    add("electrical.supply@1"),
    add("electrical.resistor@1"),
    add("electrical.ground@1"),
  ]
  s.setNodeParam(supply, "voltage", 9)
  s.setNodeParam(load, "resistance", 9)
  const wire = (n: NodeId, p: string, m: NodeId, q: string) =>
    s.connectPorts({ node: n, port: p }, { node: m, port: q }) as EdgeId
  const out = wire(supply, "pos", load, "a")
  wire(load, "b", ground, "gnd")
  wire(supply, "neg", ground, "gnd")
  s.setCableWires(id, [out])
  useSimulationStore.getState().setResult(simulate(solverDocument(useDocumentStore.getState().doc)))
  return { id, out }
}

function Panel({ id }: { id: ConnectorId }) {
  const c = useDocumentStore((s) => s.doc.connectors[id])
  return c?.kind === "cable" ? (
    <>
      <CableWires cable={c} />
      <CableBend cable={c} />
    </>
  ) : null
}

describe("a cable's wires and bends (PLAN 20.5, 20.6)", () => {
  beforeEach(resetStores)

  it("shows its resistance and what the wire it carries loses", () => {
    const { id } = setup()
    render(<Panel id={id} />)
    // 24 AWG solid copper: 84.2 mΩ/m, so 842 mΩ; 9 V / 9.842 Ω = 914 mA.
    expect(screen.getByTitle(/^842(\.\d)? mΩ$/)).toBeVisible()
    expect(screen.getByTitle(/^914(\.\d)? mA$/)).toBeVisible()
    expect(screen.getByTitle(/^770(\.\d)? mV$/)).toBeVisible()
  })

  it("takes the user's own limits and goes back to the guide", () => {
    const { id } = setup()
    render(<Panel id={id} />)
    const most = screen.getByRole("textbox", { name: "Most current (A)" })
    expect(most).toHaveValue("5")
    act(() => most.focus())
    fireEvent.change(most, { target: { value: "0.5" } })
    act(() => most.blur())
    expect(useDocumentStore.getState().doc.connectors[id]).toMatchObject({ maxCurrentA: 0.5 })
    fireEvent.click(screen.getByRole("button", { name: "Use the guide" }))
    expect(useDocumentStore.getState().doc.connectors[id]).not.toHaveProperty("maxCurrentA")
    expect(most).toHaveValue("5")
  })

  it("claims nothing about the bends of a cable that is too short", () => {
    const { id } = setup()
    act(() => useDocumentStore.getState().updateConnector(id, { lengthMm: 1 }))
    render(<Panel id={id} />)
    expect(screen.queryByText(/can lie here/)).toBeNull()
  })

  it("a schematic wire names the cable it runs in and shows it", () => {
    const { id, out } = setup()
    render(<WireProperties id={out} />)
    fireEvent.click(screen.getByRole("button", { name: "Cable" }))
    expect(useSessionStore.getState().selection).toEqual([{ kind: "connector", id }])
  })
})
