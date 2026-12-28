import { act, fireEvent, render, screen } from "@testing-library/react"
import { Mesh } from "three"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Part, Vec3 } from "@/core/schema"
import { mechanism } from "@/features/physics/testing/mechanism"
import { useDocumentStore } from "@/store/document/documentStore"
import { useOrderStore, type OrderRun } from "@/store/session/orderStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { demandRoot } from "@/test/demandRoot"
import { resetStores } from "@/test/resetStores"
import { ExplodedPart } from "./ExplodedPart"
import { OrderSection } from "./OrderSection"
import { usePartPlaces } from "./usePartPlaces"

vi.mock("@/features/viewport/theme/sceneTokens", async () => {
  const { flatSceneTokens } = await import("@/test/demandRoot")
  return { readSceneTokens: flatSceneTokens }
})

const UP: Vec3 = [0, 1, 0]
const Apart = () => usePartPlaces()?.map((p) => <ExplodedPart key={p.id} {...p} />) ?? null

describe("Order of assembly (PLAN 22.5)", () => {
  let box: Part
  let lid: Part
  const run = (): OrderRun => {
    const { doc } = useDocumentStore.getState()
    const unit = (p: Part) => ({ id: p.id, name: p.name, parts: [p.id], grounded: false, directions: [], joined: [] }) // prettier-ignore
    const legs = [{ out: UP, mm: 20 }]
    return {
      doc,
      units: [unit(box), unit(lid)],
      plan: { base: [box.id], steps: [{ moves: [lid.id], legs, onto: [box.id] }], stuck: [] },
      explosion: { offsets: new Map([[lid.id, [0, 20, 0] as Vec3]]), travels: [legs] },
      tools: [
        { unit: lid.id, tool: "over", headMm: 6, clearMm: 4 },
        { unit: box.id, tool: "in", headMm: 5, clearMm: Infinity },
      ],
      toolLengthMm: 100,
      fits: [],
      boxes: 0,
    }
  }
  beforeEach(() => {
    resetStores()
    const m = mechanism()
    box = m.box("Box", [10, 5, 10], [0, 0, 0])
    lid = m.box("Lid", [10, 1, 10], [0, 6, 0])
    useDocumentStore.setState({ doc: { ...m.doc, parts: { [box.id]: box, [lid.id]: lid } } })
  })

  it("lists the steps and the tools' room, until the assembly changes", () => {
    render(<OrderSection />)
    act(() => useOrderStore.setState({ run: run() }))
    expect(screen.getByText("Goes together in 1 step, all straight moves.")).toBeVisible()
    expect(screen.getByText("Start with Box.")).toBeVisible()
    expect(screen.getByRole("row", { name: "Lid only 4.0 mm wide, its head is 6.0 mm" })).toBeVisible() // prettier-ignore
    expect(screen.getByRole("row", { name: "Box free" })).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "1. Lid, from above" }))
    expect(useOrderStore.getState().view).toEqual({ step: 0, amount: 1 })
    act(() =>
      useDocumentStore.setState((s) => ({
        doc: { ...s.doc, parts: { ...s.doc.parts, [lid.id]: { ...lid, grounded: true } } },
      }))
    )
    expect(screen.queryByText("Start with Box.")).toBeNull()
  })

  it("names what holds a part that cannot go in", () => {
    render(<OrderSection />)
    const r = run()
    act(() => useOrderStore.setState({ run: { ...r, plan: { ...r.plan, steps: [], stuck: [{ unit: lid.id, by: [box.id] }] } } })) // prettier-ignore
    expect(screen.getByText("Lid is held by Box.")).toBeVisible()
  })

  it("draws the parts apart, asks for a frame, and never moves them in the document", async () => {
    const { doc } = useDocumentStore.getState()
    useOrderStore.setState({ run: run() })
    const r = await demandRoot(<Apart />)
    const heights = () => {
      const at: number[] = []
      r.store.getState().scene.traverse((o) => {
        if (o instanceof Mesh && o.parent?.type === "Group") at.push(o.parent.position.y)
      })
      return [...new Set(at)].sort((a, b) => a - b)
    }
    expect(heights()).toEqual([])
    const show = (view: { step: number | null; amount: number }) => () =>
      useOrderStore.getState().setView(view)
    expect(await r.framesRequested(show({ step: null, amount: 0.5 }))).toBeGreaterThan(0)
    expect(heights()).toEqual([0, 16])
    expect(await r.framesRequested(show({ step: 0, amount: 1 }))).toBeGreaterThan(0)
    expect(heights()).toEqual([0, 26])
    act(() => useSessionStore.setState({ testMode: true }))
    await act(async () => {})
    expect(heights()).toEqual([])
    expect(useDocumentStore.getState().doc).toBe(doc)
  })
})
