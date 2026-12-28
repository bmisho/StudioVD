import { describe, expect, it } from "vitest"
import type { ParamValue } from "@/core/schema"
import { cellVoltage } from "../ocv"
import { simulate } from "./simulate"
import { schematic } from "./testing"
import { runTime } from "./timeRun"

// Known answers (PLAN 19.7): converters, batteries, low supplies.

type Params = Record<string, ParamValue>
const codes = (r: ReturnType<typeof simulate>) => r.diagnostics.map((d) => d.code)

/** Battery → converter → resistor, all on one ground. */
function converted(battery: Params, converter: Params, ohms: number) {
  const b = schematic()
  const bat = b.block("electrical.battery@1", battery)
  const conv = b.block("electrical.converter@1", converter)
  const load = b.block("electrical.resistor@1", { resistance: ohms, powerRating: 1000 })
  const gnd = b.block("electrical.ground@1")
  b.wire(bat, "neg", gnd, "gnd")
  b.wire(bat, "pos", conv, "vin")
  b.wire(conv, "gnd", gnd, "gnd")
  b.wire(conv, "out", load, "a")
  b.wire(load, "b", gnd, "gnd")
  const at = (r: ReturnType<typeof simulate>, id: string) =>
    r.ports[id] ?? { effort: NaN, flow: NaN }
  const solve = (state?: Parameters<typeof simulate>[1]) => {
    const r = simulate(b.doc, state)
    return { r, out: at(r, `${conv}/out`), vin: at(r, `${conv}/vin`) }
  }
  return { ...b, bat, conv, load, solve }
}

describe("switching converter (PLAN 19.1)", () => {
  const ideal = { quiescent: 0, efficiency: 0.9 }

  it("a buck holds 5 V and draws output power over efficiency", () => {
    const { solve } = converted({ emf: 12, rInternal: 0 }, { ...ideal, quiescent: 0.01 }, 5)
    const { r, out, vin } = solve()
    expect(r.converged).toBe(true)
    expect(out.effort).toBeCloseTo(5, 9)
    expect(-out.flow).toBeCloseTo(1, 9)
    expect(vin.flow).toBeCloseTo(5 / 0.9 / 12 + 0.01, 9)
    expect(r.diagnostics).toEqual([])
  })

  it("behind a source resistance it finds the working point, not the collapsed one", () => {
    const [emf, rs, p] = [12, 1, 5 / 0.9]
    const { out, vin } = converted({ emf, rInternal: rs }, ideal, 5).solve()
    expect(out.effort).toBeCloseTo(5, 9)
    // v² − E·v + R·P = 0, the higher root.
    expect(vin.effort).toBeCloseTo((emf + Math.sqrt(emf * emf - 4 * rs * p)) / 2, 6)
  })

  it("solving again from its own memory gives the same answer", () => {
    const c = converted({ emf: 12, rInternal: 1 }, ideal, 5)
    const first = c.solve()
    const again = c.solve({ state: first.r.state })
    expect(again.vin.effort).toBeCloseTo(first.vin.effort, 9)
  })

  it("a stalled servo behind it runs whenever a working point exists (hand-solved)", () => {
    const [vout, eff, stall] = [5, 0.9, 1.01]
    const grid = [4.6, 5, 6, 7.5, 9, 12].flatMap((emf) =>
      [0.1, 0.5, 1, 1.5, 2].flatMap((rs) => [0, 4.5].map((vinMin) => ({ emf, rs, vinMin })))
    )
    for (const { emf, rs, vinMin } of grid) {
      const b = schematic()
      const bat = b.block("electrical.battery@1", { emf, rInternal: rs })
      const conv = b.block("electrical.converter@1", {
        topology: "buck-boost",
        vinMin,
        quiescent: 0,
        efficiency: eff,
      })
      const servo = b.block("electromech.servo@1")
      const gnd = b.block("electrical.ground@1")
      const frame = b.block("mechanical.groundRotational@1")
      b.wire(bat, "neg", gnd, "gnd")
      b.wire(bat, "pos", conv, "vin")
      b.wire(conv, "gnd", gnd, "gnd")
      b.wire(conv, "out", servo, "pos")
      b.wire(servo, "neg", gnd, "gnd")
      b.wire(servo, "frame", frame, "frame")
      const r = simulate(b.doc, { stalled: true })
      const root = Math.sqrt(emf * emf - (4 * rs * vout * stall) / eff) // NaN: no answer
      const works = (emf + root) / 2 >= vinMin
      const at = `${emf} V behind ${rs} Ω, needs ${vinMin} V`
      expect(r.converged, at).toBe(true)
      expect(codes(r), at).toEqual(works ? [] : ["converter-off"])
      if (works) expect(r.ports[`${conv}/vin`]?.effort, at).toBeCloseTo((emf + root) / 2, 4)
    }
  })

  it("says when the source cannot carry it, whatever state it starts from", () => {
    const c = converted({ emf: 6, rInternal: 5 }, ideal, 5)
    for (const state of [undefined, { [c.conv]: { mode: "on" } }]) {
      const { r, out } = c.solve(state ? { state } : {})
      expect(r.converged).toBe(true)
      expect(out.effort).toBeCloseTo(0, 6)
      expect(codes(r)).toEqual(["converter-off"])
    }
  })

  it("limits its output current", () => {
    const { r, out, vin } = converted(
      { emf: 12, rInternal: 0 },
      { ...ideal, currentLimit: 2 },
      1
    ).solve()
    expect(-out.flow).toBeCloseTo(2, 9)
    expect(out.effort).toBeCloseTo(2, 9)
    expect(vin.flow).toBeCloseTo(4 / 0.9 / 12, 9)
    expect(codes(r)).toEqual(["current-limit"])
  })

  it("a boost steps up, a buck-boost holds either side, a buck cannot step up", () => {
    const from = (emf: number, topology: string, vout: number) =>
      converted({ emf, rInternal: 0 }, { ...ideal, topology, vout, vinMin: 2 }, 100).solve()
    expect(from(3.7, "boost", 12).out.effort).toBeCloseTo(12, 9)
    expect(from(3, "buck-boost", 3.3).out.effort).toBeCloseTo(3.3, 9)
    expect(from(4.2, "buck-boost", 3.3).out.effort).toBeCloseTo(3.3, 9)
    const low = from(4, "buck", 5)
    expect(low.out.effort).toBeCloseTo(4, 9)
    expect(codes(low.r)).toEqual(["out-of-range"])
  })

  it("an unpowered one gives nothing, and an over-voltage input is reported", () => {
    expect(converted({ emf: 0 }, ideal, 5).solve().out.effort).toBeCloseTo(0, 9)
    expect(codes(converted({ emf: 48, rInternal: 0 }, ideal, 5).solve().r)).toEqual(["rating"])
  })
})

describe("battery (PLAN 19.2)", () => {
  it("the curves meet their published points and never rise as charge falls", () => {
    expect(cellVoltage("li-ion", 1)).toBeCloseTo(4.103, 3)
    expect((cellVoltage("lead-acid", 0.5) ?? 0) * 6).toBeCloseTo(12.24, 9)
    expect((cellVoltage("lead-acid", 1) ?? 0) * 6).toBeCloseTo(12.65, 9)
    expect(cellVoltage("fixed", 1)).toBeNull()
    for (const kind of ["li-ion", "lead-acid"])
      for (let s = 0.01; s <= 1; s += 0.01)
        expect(cellVoltage(kind, s)).toBeGreaterThanOrEqual(cellVoltage(kind, s - 0.01) ?? NaN)
  })

  const loaded = (params: Params, ohms: number) => {
    const b = schematic()
    const bat = b.block("electrical.battery@1", { rInternal: 0, ...params }, "Pack")
    const load = b.block("electrical.resistor@1", { resistance: ohms, powerRating: 1000 })
    const gnd = b.block("electrical.ground@1")
    b.wire(bat, "pos", load, "a")
    b.wire(load, "b", gnd, "gnd")
    b.wire(bat, "neg", gnd, "gnd")
    return { ...b, bat }
  }

  it("a 1 A·h battery at 1 A is half empty in half an hour, and empty after one", () => {
    const { doc, bat } = loaded({ emf: 10, capacity: 1 }, 10)
    const run = runTime(doc, { duration: 4000, dt: 10, sampleEvery: 100 })
    const half = run.times.indexOf(1800)
    expect(run.samples[half]?.signals[`${bat}/charge`]).toBeCloseTo(0.5, 9)
    const last = run.samples.at(-1)
    expect(last?.signals[`${bat}/charge`]).toBe(0)
    expect(last?.diagnostics.map((d) => d.message)).toEqual([
      "Pack ran empty after 1:00:00: what follows is not real.",
    ])
  })

  it("follows its chemistry and warns past its C-rate", () => {
    const { doc, bat } = loaded({ chemistry: "li-ion", cells: 3, capacity: 2, maxC: 5 }, 1)
    const r = simulate(doc)
    expect(r.ports[`${bat}/pos`]?.effort).toBeCloseTo(3 * 4.103, 3)
    expect(r.diagnostics.map((d) => d.message)).toEqual([
      "Pack: current 12.3 A is over its 10.0 A rating.",
    ])
  })
})

describe("low supply (PLAN 19.3)", () => {
  const uno = (volts: number) => {
    const b = schematic()
    const bat = b.block("electrical.battery@1", { emf: volts, rInternal: 0 })
    const board = b.block("mcu.arduinoUno@1", {}, "Uno")
    const gnd = b.block("electrical.ground@1")
    b.wire(bat, "neg", gnd, "gnd")
    b.wire(board, "gnd", gnd, "gnd")
    b.wire(bat, "pos", board, "vin")
    return simulate(b.doc)
  }

  it("names the pin and the voltage, and leaves unwired pins alone", () => {
    expect(uno(9).diagnostics).toEqual([])
    expect(uno(6).diagnostics.map((d) => d.message)).toEqual([
      "Uno: VIN is at 6.00 V, below the 7.00 V it needs.",
    ])
  })
})
