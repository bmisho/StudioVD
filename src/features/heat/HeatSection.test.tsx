import { act, fireEvent, render, screen } from "@testing-library/react"
import { BoxGeometry, Mesh } from "three"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { materialFromBuiltin, builtinByKey } from "@/core/materials/presets"
import { newId, type MaterialId, type NodeId, type Part } from "@/core/schema"
import { heatReport } from "@/core/thermal/heatReport"
import { schematic } from "@/core/sim/engine/testing"
import { solidOf } from "@/features/motion/solid"
import { mechanism } from "@/features/physics/testing/mechanism"
import { PartSimLook } from "@/features/viewport/simLook/PartSimLook"
import { useDocumentStore } from "@/store/document/documentStore"
import { useHeatStore } from "@/store/session/heatStore"
import { demandRoot } from "@/test/demandRoot"
import { resetStores } from "@/test/resetStores"
import { heatBodies } from "./heatBodies"
import { HeatSection } from "./HeatSection"

vi.mock("@/features/viewport/theme/sceneTokens", async () => {
  const { flatSceneTokens } = await import("@/test/demandRoot")
  return { readSceneTokens: flatSceneTokens }
})

describe("Heat check (PLAN 23.5)", () => {
  let motor: Part
  let bracket: Part
  let node: NodeId
  const doc = () => useDocumentStore.getState().doc
  const cube = solidOf(new BoxGeometry(20, 20, 20))
  const watts = { now: 0.1, worst: 5 }

  beforeEach(() => {
    resetStores()
    const pla = builtinByKey("std.pla")
    if (!pla) throw new Error("no PLA")
    const material = materialFromBuiltin(pla, newId<MaterialId>())
    const m = mechanism()
    motor = m.box("Can", [10, 10, 10], [0, 0, 0])
    bracket = { ...m.box("Bracket", [10, 10, 10], [0, -20, 0]), materialId: material.id }
    const b = schematic()
    node = b.block("electromech.dcMotor@1", {}, "Fan motor")
    const [a, z] = [m.anchor(motor, [0, -10, 0]), m.anchor(bracket, [0, -10, 0])]
    const mate = m.mate(a, z, "fixed")
    useDocumentStore.setState({
      doc: {
        ...m.doc,
        schematic: b.doc.schematic,
        parts: { [motor.id]: motor, [bracket.id]: bracket },
        anchors: { [a.id]: a, [z.id]: z },
        mates: { [mate.id]: mate },
        materials: { [material.id]: material },
      },
    })
    useDocumentStore.getState().linkNode(node, motor.id)
  })
  const sources = () => [
    { node, label: "Fan motor", ...watts },
    { node: "elsewhere", label: "R9", now: 1, worst: 1 },
  ]

  it("finds the part a block stands for and what it is mated to", () => {
    const found = heatBodies(doc(), sources(), () => cube)
    expect(found.unplaced.map((u) => u.label)).toEqual(["R9"])
    expect(found.bodies).toHaveLength(1)
    expect(found.bodies[0]).toMatchObject({ name: "Fan motor", box: null, watts })
    expect(found.bodies[0]?.touches).toEqual([{ part: "Bracket", material: "PLA", key: "std.pla" }])
    expect(found.bodies[0]?.surface.areaM2).toBeCloseTo(6 * 4e-4, 9)
  })

  it("says what softens, and colours the part until the project changes", async () => {
    const found = heatBodies(doc(), sources(), () => cube)
    const report = heatReport(found.bodies, found.boxes, 25)
    const at = report.rows[0]?.celsius ?? { now: 0, worst: 0 }
    const run = {
      doc: doc(),
      report,
      solved: true,
      unplaced: found.unplaced,
      boxed: 0,
      parts: { now: { [motor.id]: at.now }, worst: { [motor.id]: at.worst } },
    }
    render(<HeatSection />)
    const r = await demandRoot(<PartSimLook partId={motor.id} geometry={new BoxGeometry()} />)
    const tinted = () => {
      let n = 0
      r.store.getState().scene.traverse((o) => void (o instanceof Mesh && n++))
      return n
    }
    expect(tinted()).toBe(0)
    const show = () => useHeatStore.setState({ run, view: "worst" })
    expect(await r.framesRequested(show)).toBeGreaterThan(0)
    expect(tinted()).toBe(1)
    expect(screen.getByRole("listitem")).toHaveTextContent(
      /^At worst: Fan motor reaches \d+ °C on Bracket\. PLA softens at about 55 °C\.$/
    )
    expect(screen.getByText(/^No part in 3D, so not counted: R9/)).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "Off" }))
    await act(async () => {})
    expect(tinted()).toBe(0)
    act(() => useHeatStore.setState({ view: "now" }))
    act(() => useDocumentStore.getState().renameNode(node, "Other"))
    await act(async () => {})
    expect(tinted()).toBe(0)
    expect(screen.queryByRole("table")).toBeNull()
  })
})
