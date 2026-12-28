import type { ChipLogic, PinSpec } from "@/core/schema/chip"
import type { ChipDraft } from "./draft"

/** A name in program text, as a whole word (comments too: they talk about the same pin). */
const inText = (text: string, from: string, to: string) =>
  text.replace(new RegExp(`(?<![A-Za-z0-9_])${from}(?![A-Za-z0-9_])`, "g"), to)

function inLogic(logic: ChipLogic, from: string, to: string): ChipLogic {
  const key = (k: string) => (k === from ? to : k)
  if (logic.kind === "program") return logic
  if (logic.kind === "template")
    return {
      ...logic,
      roles: Object.fromEntries(Object.entries(logic.roles).map(([r, k]) => [r, key(k)])),
    }
  return {
    ...logic,
    states: logic.states.map((s) => ({
      ...s,
      outputs: Object.fromEntries(
        Object.entries(s.outputs).map(([k, v]) => [key(k), inText(v, from, to)])
      ),
    })),
    transitions: logic.transitions.map((t) => ({ ...t, when: inText(t.when, from, to) })),
  }
}

/** A pin's key changed in the ports, the pins fed from it, the logic and the program. */
export function renamed(draft: ChipDraft, from: string, to: string): ChipDraft {
  const fed = (pin: PinSpec): PinSpec =>
    "supply" in pin && pin.supply === from ? { ...pin, supply: to } : pin
  return {
    ...draft,
    ports: draft.ports.map((p) => (p.key === from ? { ...p, key: to, name: to } : p)),
    behaviour: inText(draft.behaviour, from, to),
    chip: {
      pins: Object.fromEntries(
        Object.entries(draft.chip.pins).map(([k, p]) => [k === from ? to : k, fed(p)])
      ),
      logic: inLogic(draft.chip.logic, from, to),
    },
  }
}
