import { describe, expect, it } from "vitest"
import {
  addPin,
  applyTemplate,
  removePin,
  renamePin,
  setKind,
  setLogic,
  starterChip,
  type ChipDraft,
} from "./draft"
import { draftProblem, settled } from "./draftCheck"
import { addState, removeState, starterMachine } from "./machineEdit"
import { CHIP_TEMPLATES } from "./templates"

const ready = (draft: ChipDraft) => {
  const s = settled(draft)
  return { ...s, problem: s.problem ?? draftProblem(s.draft) }
}

describe("editing a chip (PLAN 17.8)", () => {
  it("starts as a chip that can be created", () => {
    expect(ready(starterChip()).problem).toBeNull()
  })

  it.each(CHIP_TEMPLATES.map((t) => t.id))("%s can be created as picked", (id) => {
    const { draft, problem } = ready(applyTemplate(starterChip(), id))
    expect(problem).toBeNull()
    expect(draft.behaviour).not.toBe("OUT = IN")
  })

  it("picking template after template never piles up pins it does not need twice", () => {
    let d = starterChip()
    for (let i = 0; i < 3; i++) for (const t of CHIP_TEMPLATES) d = applyTemplate(d, t.id)
    expect(new Set(d.ports.map((p) => p.key)).size).toBe(d.ports.length)
    expect(d.ports.length).toBeLessThanOrEqual(8)
  })

  it("a renamed pin is renamed in the program, the supplies and the machine, whole words only", () => {
    const typed: ChipDraft = { ...starterChip(), behaviour: "IN2x = IN\nOUT = IN2x && IN" }
    expect(renamePin(typed, "IN", "Button 1")).toMatchObject({
      behaviour: "IN2x = Button_1\nOUT = IN2x && Button_1",
      was: { Button_1: "IN" },
    })
    const fed = renamePin(starterChip(), "VCC", "VDD")
    expect(fed.chip.pins.OUT).toMatchObject({ supply: "VDD" })
    const start = starterChip()
    const m = renamePin(renamePin(setLogic(start, starterMachine(start)), "IN", "A"), "OUT", "Q")
    expect(ready(m).problem).toBeNull()
    expect(ready(m).draft.behaviour).toContain("Q = ")
    // Renamed twice, it still knows the key its wires have.
    expect(renamePin(m, "Q", "R").was).toEqual({ A: "IN", R: "OUT" })
  })

  it("a power pin that goes leaves its outputs at a fixed level, and pull-ups off", () => {
    const d = starterChip()
    const input = { ...d.chip.pins.IN, kind: "digitalIn", pull: "up", supply: "VCC" }
    const pulled = { ...d, chip: { ...d.chip, pins: { ...d.chip.pins, IN: input } } } as ChipDraft
    for (const gone of [removePin(pulled, "VCC"), setKind(pulled, "VCC", "analogIn")]) {
      expect(ready(gone).problem).toBeNull()
      expect(gone.chip.pins.OUT).not.toHaveProperty("supply")
      expect(gone.chip.pins.IN).toMatchObject({ pull: "none" })
    }
  })

  it("says what is missing: no ground, two grounds, an input no longer there", () => {
    const d = starterChip()
    expect(ready(removePin(d, "GND")).problem).toMatch(/one ground/)
    expect(ready(addPin(d, "ground")).problem).toMatch(/one ground/)
    expect(ready(removePin(d, "IN")).problem).toMatch(/Not a pin or parameter: IN/)
    expect(ready(removePin(applyTemplate(d, "onDelay"), "IN")).problem).toMatch(/Input/)
  })

  it("a machine survives losing an output pin and a state in the middle", () => {
    const d = starterChip()
    const three = addState(starterMachine(d))
    const linked = { ...three, transitions: [...three.transitions, { from: 2, to: 0, when: "IN" }] }
    const two = removeState(linked, 1)
    expect(two.transitions).toEqual([{ from: 1, to: 0, when: "IN" }])
    const { draft, problem } = ready(removePin(setLogic(d, two), "OUT"))
    expect(problem).toBeNull()
    expect(draft.behaviour).not.toContain("OUT")
  })
})
