import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { appCommands } from "@/app/commands/appCommands"
import { createTestRig } from "@/core/scene/testRig"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { resetStores } from "@/test/resetStores"
import { BomDialog } from "./BomDialog"

describe("BomDialog (PLAN 18.4)", () => {
  beforeEach(resetStores)

  it("View › Bill of Materials… lists the parts with their totals and exports them", () => {
    const rig = createTestRig()
    useDocumentStore.getState().insertEntities(rig)
    const [base] = rig.parts
    if (!base) throw new Error("rig incomplete")
    useDocumentStore.getState().setPartBom(base.id, { unitCost: 12.5, currency: "EUR" })
    render(<BomDialog />)
    act(() => void appCommands.run("view.billOfMaterials"))
    const dialog = within(screen.getByRole("dialog", { name: "Bill of materials" }))
    expect(dialog.getAllByRole("row")).toHaveLength(3)
    expect(dialog.getByRole("cell", { name: "12.50 EUR" })).toBeInTheDocument()
    expect(
      dialog.getByText("2 parts · 4.748 kg · 12.50 EUR (1 line without a cost)")
    ).toBeInTheDocument()
    const run = vi.spyOn(appCommands, "run").mockImplementation(() => true)
    fireEvent.click(dialog.getByRole("button", { name: "Export CSV…" }))
    expect(run).toHaveBeenCalledWith("file.exportBomCsv")
    run.mockRestore()
    fireEvent.click(dialog.getByText("Close", { selector: "button" }))
    expect(useSessionStore.getState().dialog).toBeNull()
  })

  it("says so when the project has no parts", () => {
    useSessionStore.setState({ dialog: "bom" })
    render(<BomDialog />)
    expect(screen.getByText("The project has no parts yet.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Export CSV…" })).toBeDisabled()
  })
})
