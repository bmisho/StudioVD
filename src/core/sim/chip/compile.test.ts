import { describe, expect, it } from "vitest"
import { BlockDefSchema, type BlockDef } from "@/core/schema"
import type { ChipLogic } from "@/core/schema/chip"
import { compileLogic } from "./compile"
import { newPin } from "./newPin"
import { chipDef, digitalIn, digitalOut, ground } from "./testing"

const def = chipDef({
  pins: { GND: ground, IN: digitalIn(), OUT: digitalOut() },
  behaviour: "OUT = IN",
})
const cell = (when: string, out = "1"): ChipLogic => ({
  kind: "machine",
  states: [{ name: "Idle", outputs: { OUT: out } }],
  transitions: [{ from: 0, to: 0, when }],
})
const problem = (logic: ChipLogic, d: BlockDef = def) => {
  const c = compileLogic(logic, d)
  return "problem" in c ? c.problem : null
}
const renamed = (from: string, to: string): BlockDef =>
  JSON.parse(JSON.stringify(def).replaceAll(`"${from}"`, `"${to}"`)) as BlockDef

describe("compiling a chip's logic (PLAN 17.8)", () => {
  it("a table cell is one expression: no extra lines, comments or syntax errors", () => {
    expect(problem(cell("IN"))).toBeNull()
    expect(problem(cell("IN; OUT = 1"))).toMatch(/one expression/)
    expect(problem(cell("IN\nOUT = 1"))).toMatch(/one expression/)
    expect(problem(cell("IN # note"))).toMatch(/one expression/)
    expect(problem(cell("IN) || (1"))).toMatch(/Idle to Idle/)
    expect(problem(cell(""))).toMatch(/is empty/)
    expect(problem(cell("IN", "1 +"))).toMatch(/Idle, OUT/)
  })

  it("refuses pins named like the program's own names", () => {
    expect(problem(cell("true"), renamed("IN", "was"))).toMatch(/"was"/)
    expect(problem(cell("true"), renamed("OUT", "state"))).toMatch(/"state"/)
    expect(problem(cell("true"), renamed("IN", "dt"))).toMatch(/"dt"/)
  })

  it("asks for a role with no pin, and keeps the program of a template it does not know", () => {
    expect(problem({ kind: "template", id: "onDelay", roles: { in: "IN" } })).toMatch(/Output/)
    expect(compileLogic({ kind: "template", id: "later", roles: {} }, def)).toEqual({
      behaviour: "OUT = IN",
    })
  })
})

describe("chip definitions (scene.json v4)", () => {
  const refusal = (chip: object, over: object = {}) => {
    const r = BlockDefSchema.safeParse({ ...def, chip: { ...def.chip, ...chip }, ...over })
    return r.success ? null : r.error.issues[0]?.message
  }
  it("takes a chip whose pins and ports agree", () => {
    expect(refusal({})).toBeNull()
  })
  it("refuses pins without a port, ports without a kind, and a missing ground", () => {
    const pins = def.chip?.pins ?? {}
    expect(refusal({ pins: { ...pins, X: ground } })).toMatch(/X is not an electrical pin/)
    expect(refusal({ pins: { IN: digitalIn(), OUT: digitalOut() } })).toMatch(/GND has no kind/)
    expect(refusal({ pins: { ...pins, GND: newPin("analogIn", undefined) } })).toMatch(/one ground/)
  })
  it("refuses a supply that is not a power pin, a state that is not there, and a built-in", () => {
    const pins = { ...def.chip?.pins, OUT: digitalOut({ supply: "IN" }) }
    expect(refusal({ pins })).toMatch(/IN is not a power pin/)
    const logic = { ...cell("1"), transitions: [{ from: 0, to: 3, when: "1" }] }
    expect(refusal({ logic })).toMatch(/state that does not exist/)
    expect(refusal({}, { simModel: "mcu.pico@1" })).toMatch(/not a chip/)
  })
})
