import type { MachineLogic } from "@/core/schema/chip"
import { outputKeys } from "./compile"
import { rowKind, type ChipDraft } from "./draft"

/** A two-state table to start from: the first digital input flips the first output. */
export function starterMachine(draft: ChipDraft): MachineLogic {
  const input = draft.ports.find((p) => rowKind(draft, p) === "digitalIn")?.key
  const output = outputKeys(draft)[0]
  const when = input === undefined ? "true" : `rises(${input})`
  // With nothing to wait for, it moves on by time (a condition always true never rests).
  const after = input === undefined ? { after: 1 } : {}
  return {
    kind: "machine",
    states: [
      { name: "Off", outputs: {} },
      { name: "On", outputs: output === undefined ? {} : { [output]: "1" } },
    ],
    transitions: [
      { from: 0, to: 1, when, ...after },
      { from: 1, to: 0, when, ...after },
    ],
  }
}

export function addState(logic: MachineLogic): MachineLogic {
  const names = new Set(logic.states.map((s) => s.name))
  let n = logic.states.length + 1
  while (names.has(`State ${n}`)) n++
  return { ...logic, states: [...logic.states, { name: `State ${n}`, outputs: {} }] }
}

/** Without a state: its transitions go, the others still name the states they named. */
export function removeState(logic: MachineLogic, index: number): MachineLogic {
  const moved = (i: number) => (i > index ? i - 1 : i)
  return {
    ...logic,
    states: logic.states.filter((_, i) => i !== index),
    transitions: logic.transitions
      .filter((t) => t.from !== index && t.to !== index)
      .map((t) => ({ ...t, from: moved(t.from), to: moved(t.to) })),
  }
}

/** Without outputs the chip no longer has (their pins went or changed kind). */
export function withoutGoneOutputs(draft: ChipDraft): ChipDraft {
  const { logic } = draft.chip
  if (logic.kind !== "machine") return draft
  const keys = new Set(outputKeys(draft))
  const states = logic.states.map((s) => ({
    ...s,
    outputs: Object.fromEntries(Object.entries(s.outputs).filter(([k]) => keys.has(k))),
  }))
  return { ...draft, chip: { ...draft.chip, logic: { ...logic, states } } }
}
