import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { simulate } from "@/core/sim/engine/simulate"
import { schematic } from "@/core/sim/engine/testing"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { resetStores } from "@/test/resetStores"
import { FloodDrainSizing } from "./FloodDrainSizing"

/** A tray fed at a steady rate, with two bleed holes and a standpipe. */
function tray() {
  const b = schematic()
  const src = b.block("fluid.pressureSource@1", { pressure: 5000, medium: "water" })
  const feed = b.block("fluid.orifice@1", { holes: 1, diameter: 0.006 })
  const t = b.block("fluid.tank@1", { area: 0.2, height: 0.2, level: 0 })
  const bleed = b.block("fluid.orifice@1", { holes: 2, diameter: 0.003 })
  const pipe = b.block("fluid.standpipe@1", { diameter: 0.02, height: 0.12 })
  b.wire(src, "out", feed, "a")
  b.wire(feed, "b", t, "in")
  b.wire(t, "bottom", bleed, "a")
  b.wire(bleed, "b", t, "vent")
  b.wire(t, "bottom", pipe, "a")
  b.wire(pipe, "b", t, "vent")
  b.wire(src, "ref", t, "vent")
  useDocumentStore.setState({ doc: b.doc })
  useSimulationStore.getState().setResult(simulate(b.doc))
  return { tank: t, hole: bleed }
}

const row = (label: RegExp) => screen.getByText(label).nextElementSibling?.textContent

describe("flood-and-drain sizing (PLAN 17.5)", () => {
  beforeEach(resetStores)

  it("shows the tray's flood, hold and drain from the last solve", () => {
    const { tank } = tray()
    render(<FloodDrainSizing id={tank} />)
    expect(row(/^Flood level/)).toBe("120 mm")
    expect(row(/^Inflow at the fill port/)).toMatch(/^\d+ L\/h$/)
    expect(row(/^Time to flood/)).toMatch(/min$/)
    expect(row(/^Drain time/)).toMatch(/min$/)
    expect(row(/^Standpipe bore/)).toMatch(/\(now 20\.0 mm\)$/)
  })

  it("sizes bleed holes for the drain time typed", () => {
    const { tank } = tray()
    render(<FloodDrainSizing id={tank} />)
    const before = row(/^Bleed holes for 10\.0 min/)
    const field = screen.getByLabelText(/Target drain time/)
    act(() => field.focus())
    fireEvent.change(field, { target: { value: "40" } })
    fireEvent.blur(field)
    // Four times the time: half the diameter.
    const after = row(/^Bleed holes for 40\.0 min/)
    expect(parseFloat(after ?? "")).toBeCloseTo(parseFloat(before ?? "") / 2, 1)
  })

  it("is not shown for other blocks", () => {
    const { hole } = tray()
    const { container } = render(<FloodDrainSizing id={hole} />)
    expect(container).toBeEmptyDOMElement()
  })
})
