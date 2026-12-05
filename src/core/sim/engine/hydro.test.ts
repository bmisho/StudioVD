import { describe, expect, it } from "vitest"
import { CD_ORIFICE, G, levelAt, orificeFlow, standpipeFlow, volumeAt } from "../hydro"
import { schematic } from "./testing"
import { runTime } from "./timeRun"

// Known answers (Phase 17): gravity-fed water in time runs.

const levelIn = (run: ReturnType<typeof runTime>, node: string, k: number) =>
  Number(run.samples[k]?.signals[`${node}/level`] ?? NaN)

describe("water in a time run", () => {
  it("a tank drains through a hole as Torricelli says", () => {
    const b = schematic()
    const [area, h0, d] = [0.1, 0.2, 0.005]
    const tank = b.block("fluid.tank@1", { area, height: 0.3, level: h0 })
    const hole = b.block("fluid.orifice@1", { holes: 1, diameter: d })
    b.wire(tank, "bottom", hole, "a")
    b.wire(hole, "b", tank, "vent")
    const run = runTime(b.doc, { duration: 600, dt: 0.5, sampleEvery: 60 })
    expect(run.completed).toBe(true)
    // √h = √h0 − (Cd·a / 2A)·√(2g)·t
    const a = (Math.PI / 4) * d * d
    const at = (t: number) =>
      (Math.sqrt(h0) - ((CD_ORIFICE * a) / (2 * area)) * Math.sqrt(2 * G) * t) ** 2
    run.times.forEach((t, k) => expect(levelIn(run, tank, k)).toBeCloseTo(at(t), 3))
  })

  it("fills until the standpipe carries all the inflow, and never past the rim", () => {
    const b = schematic()
    const supply = b.block("fluid.pressureSource@1", { pressure: 5000, medium: "water" })
    const feed = b.block("fluid.orifice@1", { holes: 1, diameter: 0.004 })
    const tray = b.block("fluid.tank@1", { area: 0.05, height: 0.2, level: 0 })
    const pipe = b.block("fluid.standpipe@1", { diameter: 0.02, height: 0.1 })
    b.wire(supply, "out", feed, "a")
    b.wire(feed, "b", tray, "in")
    b.wire(tray, "bottom", pipe, "a")
    b.wire(pipe, "b", tray, "vent")
    b.wire(supply, "ref", tray, "vent")
    const run = runTime(b.doc, { duration: 1200, dt: 0.5, sampleEvery: 30 })
    const inflow = orificeFlow(1, 0.004, 5000 / (998.2 * G)) // m³/s, the head is all the supply's
    // The level the standpipe holds: over its rim by what carries `inflow`.
    let lo = 0
    let hi = 0.1
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2
      if (standpipeFlow(0.02, mid) < inflow) lo = mid
      else hi = mid
    }
    const last = levelIn(run, tray, run.times.length - 1)
    expect(last).toBeCloseTo(0.1 + lo, 3)
    expect(run.samples.at(-1)?.diagnostics.some((d) => d.code === "overflow")).toBe(false)
  })

  it("stores water in the media's voids up to their depth", () => {
    const shape = { area: 0.2, height: 0.2, mediaHeight: 0.1, porosity: 0.4 }
    expect(volumeAt(shape, 0.05)).toBeCloseTo(0.2 * 0.4 * 0.05, 12)
    expect(volumeAt(shape, 0.15)).toBeCloseTo(0.2 * (0.4 * 0.1 + 0.05), 12)
    for (const h of [0, 0.03, 0.1, 0.17])
      expect(levelAt(shape, volumeAt(shape, h))).toBeCloseTo(h, 12)
  })
})
