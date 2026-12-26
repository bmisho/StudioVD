import { describe, expect, it } from "vitest"
import type { NodeId } from "@/core/schema"
import type { ChipLogic, MachineLogic, PinSpec } from "@/core/schema/chip"
import type { SimResult } from "../engine/results"
import { simulate } from "../engine/simulate"
import { runTime } from "../engine/timeRun"
import { NOTHING_INJECTED } from "../engine/types"
import { newPin } from "./newPin"
import { CHIP_TEMPLATES, findTemplate, KIND_OF_USE } from "./templates"
import { digitalIn, digitalOut, ground, withChip } from "./testing"

const pins: Record<string, PinSpec> = { GND: ground, IN: digitalIn(), OUT: digitalOut() }
const count = {
  key: "COUNT",
  name: "Count",
  domain: "data" as const,
  direction: "out" as const,
  unit: "",
  payload: "number" as const,
}
const roles = { in: "IN", out: "OUT" }

function rig(logic: ChipLogic, set: Record<string, number> = {}, data = [] as (typeof count)[]) {
  const template = logic.kind === "template" ? findTemplate(logic.id) : undefined
  const params = (template?.params ?? []).map((p) => ({ ...p, default: set[p.key] ?? p.default }))
  const { b, u, gnd } = withChip({ pins, logic, params, data })
  const bat = b.block("electrical.battery@1", { emf: 5, rInternal: 0.001 })
  b.wire(bat, "neg", gnd, "gnd")
  const sw = b.block("electrical.switch@1")
  b.wire(bat, "pos", sw, "a")
  b.wire(sw, "b", u, "IN")
  return { doc: b.doc, u, sw }
}
const high = (r: SimResult, u: NodeId) => (r.ports[`${u}/OUT`]?.effort ?? NaN) > 2.5

/** Steady solves one after the other, the switch as listed, memories carried on. */
function presses({ doc, sw }: ReturnType<typeof rig>, levels: number[]): SimResult[] {
  let state: SimResult["state"] | undefined
  return levels.map((v) => {
    const injected = { ...NOTHING_INJECTED, signals: { [`${sw}/closed`]: v } }
    const r = simulate(doc, { injected, ...(state ? { state } : {}) })
    expect(r.diagnostics.map((d) => d.code)).not.toContain("no-settle")
    state = r.state
    return r
  })
}

describe("chip templates (PLAN 17.8)", () => {
  it("an on-delay's output rises after exactly the delay", () => {
    const { doc, u, sw } = rig({ kind: "template", id: "onDelay", roles }, { T: 0.3 })
    const injected = { ...NOTHING_INJECTED, signals: { [`${sw}/closed`]: 1 } }
    const run = runTime(doc, { duration: 1, dt: 0.01, sampleEvery: 0.01, injected })
    expect(run.completed).toBe(true)
    const first = run.samples.findIndex((s) => high(s, u))
    expect(run.times[first]).toBeCloseTo(0.3, 9)
    expect(run.samples.slice(first).every((s) => high(s, u))).toBe(true)
  })

  it("an oscillator has its period and duty in a run, its average without one", () => {
    const { doc, u } = rig({ kind: "template", id: "astable", roles }, { P: 0.5, D: 0.2 })
    const run = runTime(doc, { duration: 2, dt: 0.01, sampleEvery: 0.01 })
    const levels = run.samples.map((s) => high(s, u))
    const rises = levels.flatMap((on, i) => (on && i > 0 && !levels[i - 1] ? [run.times[i]] : []))
    expect(rises.map((t) => t?.toFixed(6))).toEqual([
      "0.500000",
      "1.000000",
      "1.500000",
      "2.000000",
    ])
    expect(levels.slice(0, 200).filter(Boolean)).toHaveLength(40)
    expect(simulate(doc).ports[`${u}/OUT`]?.effort).toBeCloseTo(1, 4)
  })

  it("a toggle changes over once per press, and a re-solve changes nothing", () => {
    const r = rig({ kind: "template", id: "toggle", roles })
    const levels = presses(r, [0, 1, 1, 0, 1, 0, 0, 1]).map((s) => high(s, r.u))
    expect(levels).toEqual([false, true, true, true, false, false, false, true])
  })

  it("a counter counts presses and starts over at N", () => {
    const logic: ChipLogic = {
      kind: "template",
      id: "counter",
      roles: { in: "IN", count: "COUNT" },
    }
    const r = rig(logic, { N: 3 }, [count])
    const seen = presses(r, [0, 1, 0, 1, 0, 1, 1, 0, 1]).map((s) => s.signals[`${r.u}/COUNT`])
    expect(seen).toEqual([0, 1, 1, 2, 2, 0, 0, 0, 1])
  })

  it("an off-delay is off at first, and holds on for the delay after the input goes", () => {
    const { doc, u, sw } = rig({ kind: "template", id: "offDelay", roles }, { T: 0.3 })
    const dt = 0.01
    let state: SimResult["state"] = {}
    const on: number[] = []
    // The input is on from 0.10 s and off from 0.20 s.
    for (let k = 0; k <= 80; k++) {
      const signals = { [`${sw}/closed`]: k >= 10 && k < 20 ? 1 : 0 }
      const clock = { time: k * dt, dt }
      const r = simulate(doc, { state, clock, injected: { ...NOTHING_INJECTED, signals } })
      if (high(r, u)) on.push(k)
      state = r.state
    }
    expect([on[0], on.at(-1), on.length]).toEqual([10, 49, 40])
  })

  it.each(CHIP_TEMPLATES.map((t) => [t.id, t] as const))("%s solves alone", (id, t) => {
    const all = Object.fromEntries(t.roles.map((r) => [r.key, r.port]))
    const kinds: Record<string, PinSpec> = { GND: ground }
    for (const r of t.roles) {
      const kind = KIND_OF_USE[r.use]
      if (kind) kinds[r.port] = newPin(kind, undefined)
    }
    const logic: ChipLogic = { kind: "template", id, roles: all }
    const data = t.roles.some((r) => r.port === "COUNT") ? [count] : []
    const { b } = withChip({ pins: kinds, logic, params: [...t.params], data })
    const r = simulate(b.doc)
    expect(r.converged).toBe(true)
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([])
  })
})

const machine = (transitions: MachineLogic["transitions"]): MachineLogic => ({
  kind: "machine",
  states: [
    { name: "Idle", outputs: {} },
    { name: "Run", outputs: { OUT: "true" } },
  ],
  transitions,
})

describe("chip state machines (PLAN 17.8)", () => {
  it("moves one state per press", () => {
    const r = rig(
      machine([
        { from: 0, to: 1, when: "rises(IN)" },
        { from: 1, to: 0, when: "rises(IN)" },
      ])
    )
    const levels = presses(r, [0, 1, 0, 1, 1]).map((s) => high(s, r.u))
    expect(levels).toEqual([false, true, true, false, false])
  })

  it("leaves a state after its time, in a run only", () => {
    const { doc, u } = rig(
      machine([
        { from: 0, to: 1, when: "true", after: 0.2 },
        { from: 1, to: 0, when: "true", after: 0.1 },
      ])
    )
    const run = runTime(doc, { duration: 0.6, dt: 0.01, sampleEvery: 0.01 })
    const levels = run.samples.map((s) => high(s, u))
    const changes = levels.flatMap((on, i) => (i > 0 && on !== levels[i - 1] ? [run.times[i]] : []))
    expect(changes.map((t) => t?.toFixed(6))).toEqual([
      "0.200000",
      "0.300000",
      "0.500000",
      "0.600000",
    ])
    expect(high(simulate(doc), u)).toBe(false)
  })

  it("says so when it never comes to rest", () => {
    const { doc } = rig(
      machine([
        { from: 0, to: 1, when: "true" },
        { from: 1, to: 0, when: "true" },
      ])
    )
    expect(simulate(doc).diagnostics.map((d) => d.code)).toContain("no-settle")
  })
})
