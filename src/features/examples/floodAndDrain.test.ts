import { beforeEach, describe, expect, it, vi } from "vitest"
import { visualsOf } from "@/core/bindings/visuals"
import { prepareGenerated } from "@/core/generators/prepare"
import { findGenerator } from "@/core/generators/registry"
import { checkIntegrity, type GeneratorParams, type NodeId } from "@/core/schema"
import { runTime } from "@/core/sim/engine/timeRun"
import { simulate } from "@/core/sim/engine/simulate"
import { heldLevel, timeToDrain, timeToFlood } from "@/core/sim/floodDrain"
import { traySetup } from "@/core/sim/floodDrainSetup"
import { ok } from "@/lib/tauri/result"
import { useDocumentStore } from "@/store/document/documentStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import { resetStores } from "@/test/resetStores"
import { floodAndDrain } from "./floodAndDrain"
import { PUMP_OFF, PUMP_ON } from "./pumpTimer"

// Generators run in-process here (the app runs them in a worker); nothing is written.
vi.mock("@/features/library/generatorClient", () => ({
  generateComponent: (id: string, major: number, params: GeneratorParams) => {
    const generator = findGenerator(id, major)
    if (!generator) throw new Error(`no ${id}`)
    return prepareGenerated(generator, params)
  },
}))
vi.mock("@/lib/tauri/files", () => ({ writeAsset: () => Promise.resolve(ok(true)) }))
vi.mock("@/lib/tauri/library", () => ({
  copyComponentIntoProject: () => Promise.resolve(ok(0)),
}))

const doc = () => useDocumentStore.getState().doc
const node = (label: string): NodeId => {
  const n = Object.values(doc().schematic.nodes).find((x) => x.label === label)
  if (!n) throw new Error(`no ${label}`)
  return n.id
}

describe("Help › Examples › Flood and drain (PLAN 17.7)", () => {
  beforeEach(resetStores)

  it("builds two stacked Euroboxes, a pump, a fill tube, a standpipe and their circuit", async () => {
    await floodAndDrain()
    expect(checkIntegrity(doc())).toEqual([])
    expect(Object.keys(doc().parts)).toHaveLength(5)
    expect(Object.keys(doc().schematic.nodes)).toHaveLength(10)
    // Both tanks stand for their boxes, so water shows in them.
    for (const label of ["Reservoir", "Flood tray"])
      expect(doc().schematic.nodes[node(label)]?.componentInstanceId).toBeDefined()
  }, 30_000)

  it("floods the tray to its standpipe and drains it in the one-hour run, as its Properties say", async () => {
    await floodAndDrain()
    const tray = node("Flood tray")
    const setup = traySetup(doc().schematic, tray, simulate(doc()))
    if (!setup?.inflow) throw new Error("no inflow")
    // A real fill: some hundreds of litres an hour after the lift and the tube's friction.
    expect(setup.inflow * 3.6e6).toBeGreaterThan(300)
    expect(setup.inflow * 3.6e6).toBeLessThan(1000)
    const flood = timeToFlood(setup.tray, setup.inflow)
    const held = heldLevel(setup.tray, setup.inflow)
    expect(flood).toBeLessThan(300)
    expect(held).toBeGreaterThan(0.12)
    expect(held).toBeLessThan(0.165 - 0.02) // 20 mm below the tray's rim at least
    expect(timeToDrain(setup.tray, 0.12) / 60).toBeGreaterThan(10)

    const { duration, dt } = useTimeRunStore.getState().settings
    expect(duration).toBe(PUMP_ON + PUMP_OFF)
    // The run the example sets up, and five minutes of the next cycle.
    const run = runTime(doc(), { duration: duration + 300, dt, sampleEvery: 10 })
    expect(run.completed).toBe(true)
    const levels = run.samples.map((r) => Number(r.signals[`${tray}/level`]))
    const at = (seconds: number) => levels[run.times.indexOf(seconds)] ?? NaN
    // The reservoir gives up the tray's water, so the pump lifts a little higher by then.
    expect(at(PUMP_ON)).toBeGreaterThan(0.12)
    expect(at(PUMP_ON)).toBeLessThanOrEqual(held + 0.001)
    const seen = new Set(run.samples.flatMap((r) => r.diagnostics.map((d) => d.code)))
    expect([...seen]).toEqual([])
    // And the 3D view has water in both boxes.
    const full = run.samples[run.times.indexOf(PUMP_ON)]
    expect(Object.keys(full ? visualsOf(doc(), full).water : {})).toHaveLength(2)

    // The timer stops the pump: the tray drains in the time its Properties give, and stays
    // empty until the next hour, when it floods again.
    const empty = run.times.find((t, i) => t > PUMP_ON && (levels[i] ?? 1) < 1e-4) ?? NaN
    const expected = timeToDrain(setup.tray, at(PUMP_ON))
    expect(Math.abs(empty - PUMP_ON - expected) / expected).toBeLessThan(0.03)
    expect(empty).toBeLessThan(PUMP_ON + PUMP_OFF)
    expect(at(PUMP_ON + PUMP_OFF - 10)).toBeLessThan(1e-4)
    expect(at(PUMP_ON + PUMP_OFF + 300)).toBeGreaterThan(0.12)
  }, 60_000)
})
