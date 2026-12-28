import { act, fireEvent, render, screen } from "@testing-library/react"
import { Mesh } from "three"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Part } from "@/core/schema"
import { mechanism } from "@/features/physics/testing/mechanism"
import { useDocumentStore } from "@/store/document/documentStore"
import { usePreferencesStore } from "@/store/preferences/preferencesStore"
import { usePrintStore, type PrintRun } from "@/store/session/printStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { demandRoot } from "@/test/demandRoot"
import { resetStores } from "@/test/resetStores"
import { PartPrintMarks } from "./PartPrintMarks"
import { printMarks } from "./printMarks"
import { PrintCheck } from "./PrintCheck"

vi.mock("@/features/viewport/theme/sceneTokens", async () => {
  const { flatSceneTokens } = await import("@/test/demandRoot")
  return { readSceneTokens: flatSceneTokens }
})

const runOf = (part: Part): PrintRun => ({
  part: part.id,
  asset: part.assetId,
  process: "fdm",
  minWallMm: 1,
  up: "y+",
  upVector: [0, 1, 0],
  arrowAt: [0, 5, 0],
  best: true,
  fit: { fits: true, sizeMm: [10, 10, 10], turnedDeg: 0 },
  supportMm2: 1234,
  thinnestMm: null,
  holes: [{ diameterMm: 3.4, count: 4, suits: ["lets M3 through"], tooSmall: false }],
  watertight: true,
})

describe("Print check (PLAN 21.6)", () => {
  let part: Part
  beforeEach(() => {
    resetStores()
    const m = mechanism()
    part = { ...m.box("Bracket", [5, 5, 5], [0, 0, 0]), bom: { method: "fdm" } }
    useDocumentStore.setState({ doc: { ...m.doc, parts: { [part.id]: part } } })
  })

  it("shows the findings while the part has the geometry that was checked", () => {
    render(<PrintCheck id={part.id} />)
    act(() => usePrintStore.setState({ run: runOf(part) }))
    expect(screen.getByText("Fits the printer: 10 × 10 × 10 mm.")).toBeVisible()
    expect(screen.getByText(/^12\.3 cm² slopes less than 45°/)).toBeVisible()
    expect(screen.getByText("No wall thinner than 1 mm.")).toBeVisible()
    expect(screen.getByRole("row", { name: "4 × 3.4 mm lets M3 through" })).toBeVisible()
    act(() =>
      useDocumentStore.setState((s) => ({
        doc: { ...s.doc, parts: { [part.id]: { ...part, assetId: "f".repeat(64) as never } } },
      }))
    )
    expect(screen.queryByText(/^Fits the printer/)).toBeNull()
  })

  it("keeps the printer's size on this computer, and says when there is no mesh yet", () => {
    render(<PrintCheck id={part.id} />)
    const width = screen.getByRole("textbox", { name: "Width" })
    fireEvent.focus(width)
    fireEvent.change(width, { target: { value: "300" } })
    fireEvent.blur(width)
    expect(usePreferencesStore.getState().printer.widthMm).toBe(300)
    fireEvent.click(screen.getByRole("button", { name: "Check print" }))
    expect(screen.getByRole("status")).toHaveTextContent("Its mesh has not loaded yet.")
  })

  it("colours the faces only while its part alone is selected", async () => {
    const run = runOf(part)
    const none = new Float32Array()
    printMarks.set(run, { support: new Float32Array(9), thin: none, holes: none })
    usePrintStore.setState({ run })
    const r = await demandRoot(<PartPrintMarks partId={part.id} />)
    const meshes = () => {
      let n = 0
      r.store.getState().scene.traverse((o) => void (o instanceof Mesh && n++))
      return n
    }
    expect(meshes()).toBe(0)
    const select = (on: boolean) => () =>
      useSessionStore.getState().select(on ? [{ kind: "part", id: part.id }] : [])
    expect(await r.framesRequested(select(true))).toBeGreaterThan(0)
    expect(meshes()).toBe(4) // the support faces, in sight and behind, and the arrow's two
    expect(await r.framesRequested(select(false))).toBeGreaterThan(0)
    expect(meshes()).toBe(0)
  })
})
