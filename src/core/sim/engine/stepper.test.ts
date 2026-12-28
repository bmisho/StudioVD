import { describe, expect, it } from "vitest"
import type { NodeId } from "@/core/schema"
import { flashToText } from "../firmware/flash"
import { parseIntelHex } from "../firmware/intelHex"
import turntable from "../firmware/samples/turntable.hex?raw"
import { schematic } from "./testing"
import { runTime } from "./timeRun"

// A stepper following its program's step pulses (PLAN 26.4): samples/turntable.c, half a turn
// forward, half a turn back, 1600 microsteps each.

const hex = parseIntelHex(turntable)
const flash = hex.ok ? flashToText(hex.flash) : ""

interface Rig {
  coils?: [string, string, string, string]
  load?: number
  microsteps?: number
  enableLow?: boolean
  dir?: boolean
  volts?: number
}

function rig(o: Rig = {}) {
  const b = schematic()
  const board = b.block("mcu.arduinoUno@1")
  const def = b.doc.schematic.blockDefs[b.doc.schematic.nodes[board]?.blockDefId ?? ("" as never)]
  if (def) def.firmware = { name: "turntable.hex", flash }
  const bat = b.block("electrical.battery@1", { emf: o.volts ?? 12, rInternal: 0 })
  const gnd = b.block("electrical.ground@1")
  const driver = b.block("driver.stepper@1", {
    enableLow: o.enableLow ?? true,
    microsteps: o.microsteps ?? 16,
    currentLimit: 1.5,
  })
  const motor = b.block("electromech.stepper@1")
  const frame = b.block("mechanical.groundRotational@1")
  b.wire(bat, "neg", gnd, "gnd")
  b.wire(bat, "pos", driver, "vm")
  b.wire(driver, "gnd", gnd, "gnd")
  b.wire(board, "gnd", gnd, "gnd")
  b.wire(board, "D2", driver, "step")
  if (o.dir !== false) b.wire(board, "D5", driver, "dir")
  b.wire(board, "D8", driver, "enable")
  const [ap, an, bp, bn] = o.coils ?? ["aPos", "aNeg", "bPos", "bNeg"]
  b.wire(driver, "aPos", motor, ap)
  b.wire(driver, "aNeg", motor, an)
  b.wire(driver, "bPos", motor, bp)
  b.wire(driver, "bNeg", motor, bn)
  b.wire(motor, "frame", frame, "frame")
  if (o.load !== undefined) {
    const load = b.block("mechanical.load@1", { torque: o.load })
    b.wire(load, "axis", motor, "shaft")
    b.wire(load, "frame", frame, "frame")
  }
  return { b, motor, driver }
}

/** The motor's angle after `duration` s, in turns, and the last sample. */
function turned({ b, motor }: { b: ReturnType<typeof schematic>; motor: NodeId }, seconds: number) {
  const r = runTime(b.doc, { duration: seconds, dt: 0.01, sampleEvery: 0.01 })
  const last = r.samples.at(-1)
  return { turns: Number(last?.state[motor]?.angle) / (2 * Math.PI), last, r }
}

// Seconds of an emulated board: a slow runner needs more than the default 5 s.
describe("a stepper with its program (Phase 26)", { timeout: 30_000 }, () => {
  it("counts every step, the ones around a reversal too", () => {
    const m = rig()
    // One run, read on the way: half a turn on, back again, and four reversals later still on step.
    const { r, turns } = turned(m, 4.4)
    const at = (seconds: number) =>
      r.samples[r.times.findIndex((t) => Math.abs(t - seconds) < 1e-6)]
    const back = at(1.4)
    expect(Number(at(0.65)?.state[m.motor]?.angle)).toBeCloseTo(Math.PI, 8)
    expect(Number(back?.state[m.motor]?.angle)).toBeCloseTo(0, 8)
    expect(turns).toBeCloseTo(0, 9)
    expect(back?.diagnostics.filter((d) => d.severity !== "info")).toEqual([])
    expect(Object.keys(back?.signals ?? {}).filter((id) => id.includes("#"))).toEqual([])
  })

  it("turns by its microsteps, and the other way with a coil turned round", () => {
    expect(turned(rig({ microsteps: 32 }), 0.65).turns).toBeCloseTo(0.25, 9)
    expect(turned(rig({ coils: ["aNeg", "aPos", "bPos", "bNeg"] }), 0.65).turns).toBeCloseTo(-0.5)
    expect(turned(rig({ coils: ["bPos", "bNeg", "aPos", "aNeg"] }), 0.65).turns).toBeCloseTo(-0.5)
    expect(turned(rig({ coils: ["aNeg", "aPos", "bNeg", "bPos"] }), 0.65).turns).toBeCloseTo(0.5)
    // DIR on nothing reads low: always back.
    expect(turned(rig({ dir: false }), 1.4).turns).toBeCloseTo(-1, 9)
  })

  it("stays put without its enable or its supply", () => {
    expect(turned(rig({ enableLow: false }), 0.65).turns).toBeCloseTo(0, 9)
    expect(turned(rig({ volts: 5 }), 0.65).turns).toBeCloseTo(0, 9)
  })

  it("carries a load up to its torque; past that it loses steps and says so", () => {
    const light = turned(rig({ load: 0.3 }), 0.65)
    expect(Math.abs(light.turns)).toBeCloseTo(0.5, 9)
    const heavy = turned(rig({ load: 0.5 }), 0.65)
    expect(Math.abs(Math.abs(heavy.turns) - 0.5)).toBeGreaterThan(0.1)
    expect(heavy.last?.diagnostics.map((d) => d.code)).toContain("lost-steps")
  })
})
