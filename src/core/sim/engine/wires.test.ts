import { describe, expect, it } from "vitest"
import type { EdgeId } from "@/core/schema"
import { powerBudget } from "../analysis/powerBudget"
import { runSweep } from "../analysis/sweep"
import { worstCase } from "../analysis/worstCase"
import { simulate } from "./simulate"
import { schematic } from "./testing"

/** 10 V into 9 Ω through a supply and a return wire, each `ohms`, in one cable. */
function loop(ohms: number, maxAmps = 0) {
  const s = schematic()
  const v = s.block("electrical.supply@1", { voltage: 10, currentLimit: 100 }, "Supply")
  const r = s.block("electrical.resistor@1", { resistance: 9, powerRating: 0 }, "Load")
  const g = s.block("electrical.ground@1")
  s.wire(v, "pos", r, "a")
  s.wire(r, "b", v, "neg")
  s.wire(v, "neg", g, "gnd")
  const [out, back] = Object.keys(s.doc.schematic.edges) as [EdgeId, EdgeId]
  const run = { cable: "c1", label: "Harness", ohms, maxAmps }
  return { doc: { ...s.doc, wires: { [out]: run, [back]: run } }, out, back, r, v }
}

describe("wires that run in cables (PLAN 20.6)", () => {
  it("drop voltage by their resistance, there and back", () => {
    const { doc, out, back, r } = loop(0.5)
    const result = simulate(doc)
    expect(result.converged).toBe(true)
    expect(result.diagnostics).toEqual([])
    expect(result.wires[out]).toMatchObject({ cable: "c1", label: "Harness" })
    expect(result.wires[out]?.amps).toBeCloseTo(1, 9)
    expect(result.wires[back]?.drop).toBeCloseTo(0.5, 9)
    expect(result.ports[`${r}/a`]?.effort).toBeCloseTo(9.5, 9)
    expect(result.dissipated).toBeCloseTo(result.supplied, 9)
    expect(Object.keys(result.power)).toHaveLength(3) // blocks only
  })

  it("stay exact however short, at mains voltage too", () => {
    const { doc, out, v } = loop(1e-5)
    const node = doc.schematic.nodes[v]
    if (node) node.paramValues = { voltage: 48, currentLimit: 100 }
    const result = simulate(doc)
    expect(result.converged).toBe(true)
    expect((result.wires[out]?.drop ?? 0) / 1e-5).toBeCloseTo(48 / 9, 4)
  })

  it("warn past their rating, naming the cable and the blocks it joins", () => {
    const { doc, r, v } = loop(0.5, 0.9)
    const found = simulate(doc).diagnostics
    expect(found).toHaveLength(2)
    expect(found[0]?.message).toBe("Harness: 1.00 A is over the 0.900 A its wire may carry.")
    expect([...(found[0]?.nodes ?? [])].sort()).toEqual([r, v].sort())
  })

  it("count in sweeps (marginal near the rating) and in the power budget", () => {
    const { doc, r } = loop(0.5, 1.05)
    const axes = [{ node: r as string, param: "resistance", values: [9, 20] }]
    const verdicts = (d: typeof doc) =>
      runSweep(d, { axes, margin: 0.1, stalled: false }).points.map((p) => p.verdict)
    expect(verdicts(doc)).toEqual(["marginal", "pass"])
    const now = simulate(doc)
    const row = powerBudget(doc, now, worstCase(doc, now)).loads.find((l) =>
      /Harness/.test(l.label)
    )
    expect(row?.now).toBeCloseTo(1, 9) // both ways, 0.5 W each
  })

  it("a circuit whose only ground is past the cable is still grounded", () => {
    const s = schematic()
    const b = s.block("electrical.supply@1", { voltage: 5 })
    const g = s.block("electrical.ground@1")
    s.wire(b, "neg", g, "gnd")
    const [e] = Object.keys(s.doc.schematic.edges) as [EdgeId]
    const wires = { [e]: { cable: "c", label: "C", ohms: 0.1, maxAmps: 0 } }
    expect(simulate({ ...s.doc, wires }).diagnostics).toEqual([])
  })
})
