import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { createTestRig } from "@/core/scene/testRig"
import { useDocumentStore } from "@/store/document/documentStore"
import { useMassViewStore } from "@/store/session/massViewStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { resetStores } from "@/test/resetStores"
import { PropertiesPanel } from "./PropertiesPanel"

function setup() {
  const rig = createTestRig()
  useDocumentStore.getState().insertEntities(rig)
  const [base, leaf] = rig.parts
  if (!base || !leaf) throw new Error("rig incomplete")
  return { base, leaf, anchor: rig.anchors[0] }
}
const region = () => screen.getByRole("region", { name: "Mass properties" })

describe("Mass properties in the inspector (PLAN 18.2)", () => {
  beforeEach(resetStores)

  it("sums every visible part when nothing is selected, naming box estimates", () => {
    setup()
    render(<PropertiesPanel />)
    const r = within(region())
    expect(r.getByText("Of 2 visible parts, at the design pose.")).toBeInTheDocument()
    // Steel boxes, 120×80×60 and 60×8×60 mm: 4.5216 + 0.22608 kg.
    expect(r.getByText("4.748 kg")).toBeInTheDocument()
    expect(r.getByText("2 of 2 estimated")).toBeInTheDocument()
  })

  it("follows the selection and leaves out hidden parts", () => {
    const { base, leaf } = setup()
    act(() => useSessionStore.getState().select([{ kind: "part", id: leaf.id }]))
    const { rerender } = render(<PropertiesPanel />)
    expect(within(region()).getByText("226.1 g")).toBeInTheDocument()
    act(() => {
      useSessionStore.getState().select([])
      useDocumentStore.getState().setPartsVisible([base.id], false)
    })
    rerender(<PropertiesPanel />)
    expect(within(region()).getByText("Of 1 visible part, at the design pose.")).toBeInTheDocument()
  })

  it("is not shown for an anchor", () => {
    const { anchor } = setup()
    if (!anchor) throw new Error("rig has anchors")
    act(() => useSessionStore.getState().select([{ kind: "anchor", id: anchor.id }]))
    render(<PropertiesPanel />)
    expect(screen.queryByRole("region", { name: "Mass properties" })).toBeNull()
  })

  it("Show in 3D turns the centre of gravity marker on", () => {
    setup()
    render(<PropertiesPanel />)
    fireEvent.click(within(region()).getByRole("switch", { name: "Show in 3D" }))
    expect(useMassViewStore.getState().showCog).toBe(true)
  })
})
