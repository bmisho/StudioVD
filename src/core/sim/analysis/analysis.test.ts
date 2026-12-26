import { describe, expect, it } from "vitest"
import type { ParamDef, ParamValue } from "@/core/schema"
import { simulate } from "../engine/simulate"
import { schematic } from "../engine/testing"
import { findModel } from "../models/registry"
import { powerBudget } from "./powerBudget"
import { rangeValues, runSweep, sweepProblem, type SweepSpec } from "./sweep"
import { sweepCsv } from "./sweepCsv"
import { worstCase } from "./worstCase"

// The worst case, the power budget and sweeps (PLAN 19.4-19.7), against hand calculations.

const [EMF, RS, RM] = [6, 0.5, 2]

/** A motor turning a 2 mN·m load beside a servo that needs 4.8 V, on one battery. */
function robot(battery: Record<string, ParamValue> = {}) {
  const b = schematic()
  const params = { emf: EMF, rInternal: RS, capacity: 2, charge: 0.5, ...battery }
  const bat = b.block("electrical.battery@1", params, "Pack")
  const motor = b.block("electromech.dcMotor@1", { resistance: RM, kt: 0.01, ke: 0.01 }, "Motor")
  const servo = b.block(
    "electromech.servo@1",
    { idleCurrent: 0.01, stallCurrent: 1, minVoltage: 4.8 },
    "Servo"
  )
  const load = b.block("mechanical.load@1", { torque: -0.002 })
  const gnd = b.block("electrical.ground@1")
  const frame = b.block("mechanical.groundRotational@1")
  b.wire(bat, "neg", gnd, "gnd")
  for (const id of [motor, servo]) {
    b.wire(bat, "pos", id, "pos")
    b.wire(id, "neg", gnd, "gnd")
    b.wire(id, "frame", frame, "frame")
  }
  b.wire(motor, "shaft", load, "axis")
  b.wire(load, "frame", frame, "frame")
  return { ...b, bat, motor, servo }
}

describe("worst case (PLAN 19.4)", () => {
  it("stalls motor and servo together and names what browns out only then", () => {
    const { doc, bat, motor } = robot()
    const now = simulate(doc)
    expect(now.ports[`${motor}/pos`]?.flow).toBeCloseTo(0.2, 6) // τ / kt
    expect(now.diagnostics.filter((d) => d.severity !== "info")).toEqual([])
    const worst = worstCase(doc, now)
    // Motor V / R beside the servo's 1.01 A, behind the battery's resistance.
    const v = (EMF - RS * 1.01) / (1 + RS / RM)
    expect(worst.result.ports[`${bat}/pos`]?.effort).toBeCloseTo(v, 4)
    expect(worst.onlyThen.map((d) => d.message)).toEqual([
      `Servo: + is at ${v.toPrecision(3)} V, below the 4.80 V it needs.`,
    ])
  })
})

describe("power budget (PLAN 19.5)", () => {
  it("balances, and gives the battery's life from its charge", () => {
    const { doc, bat, motor } = robot()
    const now = simulate(doc)
    const budget = powerBudget(doc, now, worstCase(doc, now))
    expect(budget.solved).toBe(true)
    const [pack] = budget.sources
    expect(pack?.node).toBe(bat)
    expect(pack?.now.amps).toBeCloseTo(0.21, 4)
    expect(pack?.life.now).toBeCloseTo((2 * 0.5) / 0.21, 2)
    for (const at of ["now", "worst"] as const)
      expect(budget.loads.reduce((s, l) => s + l[at], 0)).toBeCloseTo(budget.total[at], 6)
    // The motor's share is what it takes from its wires, its shaft's work included.
    const v = EMF - RS * 0.21
    expect(budget.loads.find((l) => l.node === motor)?.now).toBeCloseTo(v * 0.2, 4)
  })

  it("no capacity, no life", () => {
    const { doc } = robot({ capacity: 0 })
    const now = simulate(doc)
    expect(powerBudget(doc, now, worstCase(doc, now)).sources[0]?.life).toEqual({
      now: null,
      worst: null,
    })
  })
})

describe("sweep (PLAN 19.6)", () => {
  /** 10 V across a resistor rated 1 W: it fails under 100 Ω, is near under 111 Ω. */
  function rated() {
    const b = schematic()
    const bat = b.block("electrical.battery@1", { emf: 10, rInternal: 0 }, "Pack")
    const r = b.block("electrical.resistor@1", { powerRating: 1 }, "R1")
    const gnd = b.block("electrical.ground@1")
    b.wire(bat, "pos", r, "a")
    b.wire(r, "b", gnd, "gnd")
    b.wire(bat, "neg", gnd, "gnd")
    return { ...b, bat, r }
  }
  const spec = (node: string, values: number[], more: Partial<SweepSpec> = {}): SweepSpec => ({
    axes: [{ node, param: "resistance", values }],
    margin: 0.1,
    stalled: false,
    ...more,
  })

  it("passes, comes close and fails where the rating says, and leaves the document alone", () => {
    const { doc, r } = rated()
    const before = structuredClone(doc)
    const sweep = runSweep(doc, spec(r, [90, 105, 120]))
    expect(sweep.points.map((p) => p.verdict)).toEqual(["fail", "marginal", "pass"])
    expect(sweep.points[0]?.reasons[0]).toMatch(/^R1: power 1.11 W is over/)
    expect(sweep.points[1]?.reasons).toEqual(["R1 is within 10 % of a rating."])
    expect(doc).toEqual(before)
    expect(runSweep(doc, spec(r, [105], { margin: 0 })).points[0]?.verdict).toBe("pass")
  })

  it("each point of a grid is the single solve with those values", () => {
    const { doc, bat, r } = rated()
    const grid = runSweep(doc, {
      ...spec(r, [50, 200]),
      axes: [
        { node: r, param: "resistance", values: [50, 200] },
        { node: bat, param: "emf", values: [5, 10, 20] },
      ],
    })
    expect(grid.points).toHaveLength(6)
    for (const p of grid.points) {
      const [ohms = 0, emf = 0] = p.values
      const own = structuredClone(doc)
      Object.assign(own.schematic.nodes[r]?.paramValues ?? {}, { resistance: ohms })
      Object.assign(own.schematic.nodes[bat]?.paramValues ?? {}, { emf })
      const single = simulate(own)
      expect(p.supplied).toBe(single.supplied)
      expect(p.verdict === "fail").toBe(single.diagnostics.length > 0)
    }
  })

  it("judges the worst case when asked", () => {
    const { doc, bat } = robot()
    const axes = [{ node: bat, param: "rInternal", values: [0.1, 0.5] }]
    const verdicts = (stalled: boolean) =>
      runSweep(doc, { axes, margin: 0, stalled }).points.map((p) => p.verdict)
    expect(verdicts(false)).toEqual(["pass", "pass"])
    expect(verdicts(true)).toEqual(["pass", "fail"])
  })

  it("refuses what it cannot run", () => {
    const param = (key: string): ParamDef | undefined =>
      findModel("electrical.resistor@1")?.params.find((p) => p.key === key)
    const r = param("resistance")
    expect(sweepProblem(spec("n", [100]), [r])).toBeNull()
    expect(sweepProblem(spec("n", []), [r])).toMatch(/at least one/)
    expect(sweepProblem(spec("n", [-1]), [r])).toMatch(/cannot be -1/)
    expect(sweepProblem(spec("n", [1]), [undefined])).toMatch(/number parameters/)
    const wide = Array.from({ length: 60 }, (_, i) => i + 1)
    const two = [
      { node: "a", param: "resistance", values: wide },
      { node: "b", param: "resistance", values: wide },
    ]
    expect(sweepProblem(spec("n", [], { axes: two }), [r, r])).toMatch(/3600 points/)
  })

  it("ranges include both ends; the CSV holds a row per point", () => {
    expect(rangeValues(0.1, 0.3, 3)).toEqual([0.1, 0.2, 0.3])
    const { doc, r } = rated()
    const lines = sweepCsv(runSweep(doc, spec(r, [90, 120])), ["R1 Resistance (Ω)"]).split("\r\n")
    expect(lines[0]).toBe("R1 Resistance (Ω),Result,Supplied (W),Findings")
    expect(lines[1]).toMatch(/^90,fail,1.11111111,/)
    expect(lines[2]).toBe("120,pass,0.833333333,")
  })
})
