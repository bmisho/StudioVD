import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { createTestRig } from "@/core/scene/testRig"
import { useDocumentStore } from "@/store/document/documentStore"
import { resetStores } from "@/test/resetStores"
import { PartBomSection } from "./PartBomSection"

function setup() {
  const rig = createTestRig()
  useDocumentStore.getState().insertEntities(rig)
  useDocumentStore.temporal.getState().clear()
  const [base] = rig.parts
  if (!base) throw new Error("rig incomplete")
  render(<PartBomSection id={base.id} />)
  fireEvent.click(screen.getByRole("button", { name: "Bill of materials" }))
  return () => useDocumentStore.getState().doc.parts[base.id]?.bom
}
const type = (label: string, ...texts: string[]) => {
  const field = screen.getByLabelText(label)
  act(() => field.focus())
  for (const value of texts) fireEvent.change(field, { target: { value } })
  act(() => field.blur())
}

describe("PartBomSection (PLAN 18.3)", () => {
  beforeEach(resetStores)

  it("typing a cost is one undo entry; a decimal comma is read", () => {
    const bom = setup()
    type("Unit cost", "1", "12", "12,", "12,5", "12,50")
    expect(bom()).toEqual({ unitCost: 12.5 })
    expect(useDocumentStore.temporal.getState().pastStates).toHaveLength(1)
    act(() => useDocumentStore.temporal.getState().undo())
    expect(bom()).toBeUndefined()
  })

  it("keeps the last valid value and shows it after the edit", () => {
    const bom = setup()
    type("Currency", "e", "eu", "eur")
    type("Currency", "EU")
    expect(bom()).toEqual({ currency: "EUR" })
    expect(screen.getByLabelText("Currency")).toHaveValue("EUR")
  })

  it("clearing the only field removes the record", () => {
    const bom = setup()
    type("Vendor", "Acme")
    expect(bom()).toEqual({ vendor: "Acme" })
    type("Vendor", "")
    expect(bom()).toBeUndefined()
  })
})
