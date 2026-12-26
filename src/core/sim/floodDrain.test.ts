import { describe, expect, it } from "vitest"
import { schematic } from "./engine/testing"
import { runTime } from "./engine/timeRun"
import { simulate } from "./engine/simulate"
import {
  bleedDiameterFor,
  heldLevel,
  outflow,
  standpipeDiameterFor,
  timeToDrain,
  timeToFlood,
  type Tray,
} from "./floodDrain"
import { traySetup } from "./floodDrainSetup"
import { CD_ORIFICE, G, orificeFlow, standpipeFlow } from "./hydro"

// Flood-and-drain sizing (Phase 17.5): closed forms against hand values, and against the
// solver's own time run of the same tray.

const holes = (n: number, d: number) => ({ cdArea: n * CD_ORIFICE * (Math.PI / 4) * d * d })
const tray = (over: Partial<Tray> = {}): Tray => ({
  shape: { area: 0.2, height: 0.2, mediaHeight: 0, porosity: 1 },
  holes: holes(2, 0.004),
  standpipes: [{ diameter: 0.025, height: 0.12 }],
  start: 0,
  ...over,
})

/** The run's level at each sample. */
const levels = (run: ReturnType<typeof runTime>, node: string) =>
  run.samples.map((s) => Number(s.signals[`${node}/level`]))

describe("drain time", () => {
  it("is Torricelli's 2A√h/(Cd·a·√(2g)) for an open tray", () => {
    // 0.2 m², two 4 mm holes, 0.12 m: 2·0.2·√0.12 / (2·0.61·π/4·0.004²·√(2g)) = 1600.0 s.
    expect(timeToDrain(tray(), 0.12)).toBeCloseTo(2040.82, 1)
  })
  it("counts only the voids inside the media, band by band", () => {
    const media = (m: number) => tray({ shape: { ...tray().shape, mediaHeight: m, porosity: 0.4 } })
    expect(timeToDrain(media(0.2), 0.12)).toBeCloseTo(0.4 * timeToDrain(tray(), 0.12), 9)
    const k = holes(2, 0.004).cdArea * Math.sqrt(2 * G)
    const split = (2 * 0.2 * (0.4 * Math.sqrt(0.05) + Math.sqrt(0.12) - Math.sqrt(0.05))) / k
    expect(timeToDrain(media(0.05), 0.12)).toBeCloseTo(split, 9)
  })
  it("matches the solver's time run of the same tray to 1 %", () => {
    const b = schematic()
    const t = b.block("fluid.tank@1", { area: 0.2, height: 0.2, level: 0.12 })
    const h = b.block("fluid.orifice@1", { holes: 2, diameter: 0.004 })
    b.wire(t, "bottom", h, "a")
    b.wire(h, "b", t, "vent")
    const run = runTime(b.doc, { duration: 1200, dt: 0.5, sampleEvery: 60 })
    const at = levels(run, t)
    run.times.forEach((time, i) => {
      const left = timeToDrain(tray(), at[i] ?? 0)
      expect(Math.abs(timeToDrain(tray(), 0.12) - left - time)).toBeLessThan(0.01 * 2040)
    })
  })
})

describe("flooding", () => {
  const q = 400 / 3.6e6 // 400 L/h, m³/s
  it("holds the level where holes and standpipe take the inflow", () => {
    const h = heldLevel(tray(), q)
    expect(h).toBeGreaterThan(0.12)
    expect(outflow(tray(), h)).toBeCloseTo(q, 12)
    expect(heldLevel(tray({ standpipes: [] }), q)).toBe(Infinity) // spills over the rim
  })
  it("takes ∫A dh/(Q − Q_holes) to reach the standpipe, or never", () => {
    // No holes: plain V/Q.
    expect(timeToFlood(tray({ holes: { cdArea: 0 } }), q)).toBeCloseTo((0.2 * 0.12) / q, 3)
    expect(timeToFlood(tray({ holes: holes(20, 0.01) }), q)).toBe(Infinity)
  })
  it("agrees with a time run fed at a steady rate", () => {
    const b = schematic()
    const src = b.block("fluid.pressureSource@1", { pressure: 5000, medium: "water" })
    const feed = b.block("fluid.orifice@1", { holes: 1, diameter: 0.006 })
    const t = b.block("fluid.tank@1", { area: 0.2, height: 0.2, level: 0 })
    const bleed = b.block("fluid.orifice@1", { holes: 2, diameter: 0.004 })
    const pipe = b.block("fluid.standpipe@1", { diameter: 0.025, height: 0.12 })
    b.wire(src, "out", feed, "a")
    b.wire(feed, "b", t, "in")
    b.wire(t, "bottom", bleed, "a")
    b.wire(bleed, "b", t, "vent")
    b.wire(t, "bottom", pipe, "a")
    b.wire(pipe, "b", t, "vent")
    b.wire(src, "ref", t, "vent")
    const setup = traySetup(b.doc.schematic, t, simulate(b.doc))
    expect(setup?.holeBlocks).toBe(1)
    expect(setup?.tray.standpipes).toEqual([{ diameter: 0.025, height: 0.12 }])
    const inflow = orificeFlow(1, 0.006, 5000 / (998.2 * G))
    expect(setup?.inflow).toBeCloseTo(inflow, 7)
    if (!setup) return
    const flood = timeToFlood(setup.tray, inflow)
    const run = runTime(b.doc, { duration: flood * 2, dt: 0.5, sampleEvery: 1 })
    const at = levels(run, t)
    const reached = run.times[at.findIndex((l) => l >= 0.12)] ?? NaN
    expect(Math.abs(reached - flood) / flood).toBeLessThan(0.01)
    expect(at.at(-1)).toBeCloseTo(heldLevel(setup.tray, inflow), 3)
  })
})

describe("sizing", () => {
  it("finds the bleed holes that drain a full tray in a set time", () => {
    const d = bleedDiameterFor(tray(), 4, 600)
    expect(timeToDrain(tray({ holes: holes(4, d), standpipes: [] }), 0.12)).toBeCloseTo(600, 6)
    expect(bleedDiameterFor(tray(), 0, 600)).toBe(Infinity)
  })
  it("finds the standpipe that carries the whole inflow below the rim", () => {
    const q = 1000 / 3.6e6
    const d = standpipeDiameterFor(0.05, q)
    expect(standpipeFlow(d, 0.05)).toBeCloseTo(q, 9)
    expect(standpipeDiameterFor(0, q)).toBe(Infinity)
  })
  it("ignores blocks other than a tank", () => {
    const b = schematic()
    const h = b.block("fluid.orifice@1", {})
    expect(traySetup(b.doc.schematic, h, null)).toBeUndefined()
  })
})
