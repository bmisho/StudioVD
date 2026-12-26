import { describe, expect, it } from "vitest"
import type { NodeId } from "@/core/schema"
import { simulate } from "../engine/simulate"
import { digitalIn, digitalOut, ground, power, withChip, type ChipParts } from "./testing"

/** A chip on a 5 V battery with next to no internal resistance. */
function powered(parts: ChipParts, volts = 5) {
  const { b, u, gnd } = withChip(parts)
  const bat = b.block("electrical.battery@1", { emf: volts, rInternal: 1e-3 })
  b.wire(bat, "neg", gnd, "gnd")
  b.wire(bat, "pos", u, "VCC")
  return { b, u, gnd, bat }
}
const solve = (b: { doc: Parameters<typeof simulate>[0] }) => {
  const r = simulate(b.doc)
  expect(r.converged).toBe(true)
  const at = (n: NodeId, p: string) => r.ports[`${n}/${p}`] ?? { effort: NaN, flow: NaN }
  return { r, at, codes: r.diagnostics.map((d) => d.code) }
}

describe("chip pins in the circuit (PLAN 17.8)", () => {
  it("a push-pull output is its supply behind its resistance, and draws from it", () => {
    const { b, u, gnd } = powered({
      pins: { VCC: power({ iq: 0.002 }), GND: ground, OUT: digitalOut({ supply: "VCC" }) },
      behaviour: "OUT = true",
    })
    const load = b.block("electrical.resistor@1", { resistance: 400 })
    b.wire(u, "OUT", load, "a")
    b.wire(load, "b", gnd, "gnd")
    const { at, r } = solve(b)
    // 5 V over 100 Ω + 400 Ω: 10 mA, 4 V.
    expect(at(u, "OUT").effort).toBeCloseTo(4, 4)
    expect(at(u, "OUT").flow).toBeCloseTo(-0.01, 6)
    expect(at(u, "VCC").flow).toBeCloseTo(0.012, 6)
    // The chip keeps its own losses: 2 mA at 5 V and 10 mA through 100 Ω.
    expect(r.power[u]).toBeCloseTo(0.01 + 0.01, 5)
  })

  it("at half duty takes half the load's current from the supply", () => {
    const { b, u, gnd } = powered({
      pins: { VCC: power(), GND: ground, OUT: digitalOut({ supply: "VCC" }) },
      behaviour: "OUT = 0.5",
    })
    const load = b.block("electrical.resistor@1", { resistance: 400 })
    b.wire(u, "OUT", load, "a")
    b.wire(load, "b", gnd, "gnd")
    const { at } = solve(b)
    expect(at(u, "OUT").flow).toBeCloseTo(-0.005, 6)
    expect(at(u, "VCC").flow).toBeCloseTo(0.0025, 6)
  })

  it.each([
    [true, 5],
    [false, (5 * 100) / 10_100],
  ])("an open-drain output with a pull-up, set to %s", (level, volts) => {
    const { b, u, bat } = powered({
      pins: { VCC: power(), GND: ground, OUT: digitalOut({ drive: "openDrain" }) },
      behaviour: `OUT = ${level}`,
    })
    const pull = b.block("electrical.resistor@1", { resistance: 10_000 })
    b.wire(bat, "pos", pull, "a")
    b.wire(pull, "b", u, "OUT")
    expect(solve(b).at(u, "OUT").effort).toBeCloseTo(volts, 4)
  })

  it.each([
    [0.5, false, false],
    [2.5, true, false],
    [1.5, false, true],
  ])("a digital input at %s V reads %s", (volts, level, undefinedLevel) => {
    const { b, u, gnd } = withChip({
      pins: { GND: ground, IN: digitalIn() },
      data: [{ key: "q", name: "Q", domain: "data", direction: "out", unit: "", payload: "bool" }],
      behaviour: "q = IN",
    })
    const bat = b.block("electrical.battery@1", { emf: volts })
    b.wire(bat, "neg", gnd, "gnd")
    b.wire(bat, "pos", u, "IN")
    const { r, codes } = solve(b)
    expect(r.signals[`${u}/q`]).toBe(level)
    expect(codes.includes("undefined-level")).toBe(undefinedLevel)
  })

  it("a pulled-up input reads on with nothing wired to it", () => {
    const pins = {
      VCC: power(),
      GND: ground,
      IN: digitalIn({ pull: "up", supply: "VCC", r: 10_000 }),
    }
    const { b, u } = powered({ pins })
    expect(solve(b).at(u, "IN").effort).toBeCloseTo(5, 4)
  })

  it("a current sink sets an LED's current, and says when it runs out of volts", () => {
    const run = (volts: number) => {
      const { b, u, bat } = powered(
        {
          pins: { VCC: power(), GND: ground, LED: { kind: "currentSink", compliance: 0.5 } },
          behaviour: "LED = 0.02",
        },
        volts
      )
      const led = b.block("electrical.led@1")
      b.wire(bat, "pos", led, "anode")
      b.wire(led, "cathode", u, "LED")
      const { at, codes } = solve(b)
      return { i: at(u, "LED").flow, codes }
    }
    expect(run(5).i).toBeCloseTo(0.02, 5)
    expect(run(5).codes).not.toContain("compliance")
    expect(run(1.9).i).toBeLessThan(0.019)
    expect(run(1.9).codes).toContain("compliance")
  })

  it("an analog output stops at its supply, and says so", () => {
    const { b, u, gnd } = powered({
      pins: {
        VCC: power(),
        GND: ground,
        OUT: { kind: "analogOut", supply: "VCC", rOut: 1, iMax: 0.001 },
      },
      behaviour: "OUT = 9",
    })
    const load = b.block("electrical.resistor@1", { resistance: 1000 })
    b.wire(u, "OUT", load, "a")
    b.wire(load, "b", gnd, "gnd")
    const { at, codes } = solve(b)
    expect(at(u, "OUT").effort).toBeCloseTo((5 * 1000) / 1001, 3)
    expect(at(u, "VCC").flow).toBeCloseTo(-at(u, "OUT").flow, 9)
    expect(codes).toEqual(expect.arrayContaining(["clipping", "rating"]))
  })

  it.each([
    [2.8, "brownout"],
    [6, "rating"],
    [0, "unpowered"],
  ])("a 3 to 5.5 V supply at %s V reports %s", (volts, code) => {
    const { b } = powered({ pins: { VCC: power({ vMin: 3, vMax: 5.5 }), GND: ground } }, volts)
    expect(solve(b).codes).toContain(code)
  })
})
