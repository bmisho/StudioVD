import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { Mesh } from "three"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Mate, MateId, SceneDocument } from "@/core/schema"
import { mechanism } from "@/features/physics/testing/mechanism"
import { useDocumentStore } from "@/store/document/documentStore"
import { useMotionStore } from "@/store/session/motionStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { demandRoot } from "@/test/demandRoot"
import { resetStores } from "@/test/resetStores"
import { MotionCheck } from "./MotionCheck"
import { MotionGhosts } from "./MotionGhosts"

vi.mock("@/features/viewport/theme/sceneTokens", async () => {
  const { flatSceneTokens } = await import("@/test/demandRoot")
  return { readSceneTokens: flatSceneTokens }
})

/** A block on a slider along x; a wall 20 mm in front of it. */
function setup(limits?: Mate["limits"]) {
  const m = mechanism()
  const rail = m.box("Rail", [50, 1, 5], [0, -10, 0], { grounded: true })
  const block = m.box("Block", [5, 5, 5], [0, 0, 0])
  m.box("Wall", [1, 5, 5], [26, 0, 0], { grounded: true })
  const mate = m.mate(
    m.anchor(rail, [0, 0, 0], [1, 0, 0], [0, 1, 0]),
    m.anchor(block, [0, 0, 0], [1, 0, 0], [0, 1, 0]),
    "prismatic",
    limits ? { limits } : {}
  )
  useDocumentStore.setState({ doc: m.doc as SceneDocument })
  return { id: mate.id, block }
}

function Panel({ id }: { id: MateId }) {
  const mate = useDocumentStore((s) => s.doc.mates[id])
  return mate ? <MotionCheck mate={mate} /> : null
}

const check = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Check" }))
  await waitFor(() => expect(useMotionStore.getState().running).toBeNull(), { timeout: 5000 })
}

describe("Check motion (PLAN 20.3, 20.4)", () => {
  beforeEach(resetStores)

  it("says what is hit and how far it moves, and sets the limits to that", async () => {
    const { id } = setup({ min: -10, max: 30 })
    render(<Panel id={id} />)
    await check()
    expect(
      screen.getByText(/Moves freely from -10\.00 mm to 20\.\d\d mm, then collides/)
    ).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: /Block hits Wall/ }))
    const { run, index } = useMotionStore.getState()
    expect(run?.result.samples[index]?.clashes).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "Use the free range as limits" }))
    const limits = useDocumentStore.getState().doc.mates[id]?.limits
    expect(limits?.min).toBe(-10)
    expect(limits?.max).toBeGreaterThan(20)
    expect(limits?.max).toBeLessThan(20.16)
    // Its own limits do not make the check stale; a part that moves does.
    expect(screen.getByText(/Moves freely/)).toBeVisible()
    act(() =>
      useDocumentStore.setState((s) => {
        const [part] = Object.values(s.doc.parts)
        if (!part) throw new Error("no part")
        const parts = { ...s.doc.parts, [part.id]: { ...part, name: "Other" } }
        return { doc: { ...s.doc, parts } }
      })
    )
    expect(screen.queryByText(/Moves freely/)).toBeNull()
  })

  it("says why a joint cannot be checked", async () => {
    const { id, block } = setup()
    useDocumentStore.setState((s) => ({
      doc: {
        ...s.doc,
        parts: { ...s.doc.parts, [block.id]: { ...block, grounded: true } },
      },
    }))
    render(<Panel id={id} />)
    await check()
    expect(screen.getByRole("status")).toHaveTextContent("Both of its parts are fixed")
  })

  it("draws the moving part's ghosts while its mate is selected, and moves no part", async () => {
    const { id } = setup({ min: -10, max: 30 })
    render(<Panel id={id} />)
    await check()
    const before = useDocumentStore.getState().doc
    const r = await demandRoot(<MotionGhosts />)
    const meshes = () => {
      let n = 0
      r.store.getState().scene.traverse((o) => void (o instanceof Mesh && n++))
      return n
    }
    expect(meshes()).toBe(0)
    await r.framesRequested(() => useSessionStore.getState().select([{ kind: "mate", id }]))
    const fan = meshes()
    expect(fan).toBeGreaterThanOrEqual(7)
    expect(fan).toBeLessThanOrEqual(8)
    // The last position: the block and the wall in red, and a dot where they meet.
    expect(
      await r.framesRequested(() => useMotionStore.getState().show(Number.MAX_SAFE_INTEGER))
    ).toBeGreaterThan(0)
    expect(meshes()).toBeGreaterThanOrEqual(fan + 1)
    expect(await r.framesRequested(() => useSessionStore.getState().select([]))).toBeGreaterThan(0)
    expect(meshes()).toBe(0)
    expect(useDocumentStore.getState().doc).toBe(before)
    await r.unmount()
  })
})
