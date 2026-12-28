import type { BlockDef, ParamDef, Port } from "@/core/schema"
import { pinOf, type Chip, type ChipLogic, type PinKind, type PinSpec } from "@/core/schema/chip"
import { localKey } from "@/core/library/userComponent/keys"
import { compileLogic } from "./compile"
import { newPin } from "./newPin"
import { renamed } from "./rename"
import { without } from "./without"
import { findTemplate, KIND_OF_USE, type TemplateRole } from "./templates"

// A chip while the chip maker edits it (PLAN 17.8): pure steps from one draft to the next.

export interface ChipDraft {
  name: string
  ports: Port[]
  params: ParamDef[]
  behaviour: string
  chip: Chip
  /** New pin key → the key it had when the draft was opened, so its wires can follow. */
  was: Readonly<Record<string, string>>
}

/** What a row of the pin table is: a pin kind, or a data port in or out. */
export type RowKind = PinKind | "dataIn" | "dataOut"

const SIDES: Readonly<Record<RowKind, NonNullable<Port["side"]>>> = {
  power: "top",
  ground: "bottom",
  digitalIn: "left",
  analogIn: "left",
  dataIn: "left",
  digitalOut: "right",
  analogOut: "right",
  currentSink: "right",
  dataOut: "right",
}
const NEW_NAMES: Readonly<Record<RowKind, string>> = {
  power: "VCC",
  ground: "GND",
  digitalIn: "IN",
  analogIn: "AIN",
  dataIn: "DIN",
  digitalOut: "OUT",
  analogOut: "AOUT",
  currentSink: "SINK",
  dataOut: "DOUT",
}

const isData = (kind: RowKind): kind is "dataIn" | "dataOut" =>
  kind === "dataIn" || kind === "dataOut"

function portOf(key: string, name: string, kind: RowKind): Port {
  const place = { key, name, side: SIDES[kind] }
  return isData(kind)
    ? {
        ...place,
        domain: "data",
        direction: kind === "dataIn" ? "in" : "out",
        unit: "",
        payload: "number",
      }
    : { ...place, domain: "electrical", direction: "terminal", unit: "V" }
}

export const rowKind = (draft: Pick<ChipDraft, "chip">, port: Port): RowKind =>
  pinOf(draft.chip, port.key)?.kind ?? (port.direction === "in" ? "dataIn" : "dataOut")

export const powerPins = (chip: Chip): string[] =>
  Object.keys(chip.pins).filter((k) => chip.pins[k]?.kind === "power")

/** The draft with its program made again from its logic, and why that could not be done. */
export function compiled(draft: ChipDraft): { draft: ChipDraft; problem: string | null } {
  const c = compileLogic(draft.chip.logic, draft)
  return "problem" in c
    ? { draft, problem: c.problem }
    : { draft: { ...draft, behaviour: c.behaviour }, problem: null }
}

const withPins = (draft: ChipDraft, pins: Chip["pins"], ports: Port[]): ChipDraft => ({
  ...draft,
  ports,
  chip: { ...draft.chip, pins },
})

export function addPin(draft: ChipDraft, kind: RowKind, name = NEW_NAMES[kind]): ChipDraft {
  const key = localKey(name, new Set(draft.ports.map((p) => p.key)), "p")
  const pins = isData(kind)
    ? draft.chip.pins
    : { ...draft.chip.pins, [key]: newPin(kind, powerPins(draft.chip)[0]) }
  return withPins(draft, pins, [...draft.ports, portOf(key, key, kind)])
}

/** Pins without the ones that went: nothing is fed from a power pin that is not there. */
function unfed(pins: Chip["pins"]): Chip["pins"] {
  const fed = (pin: PinSpec): PinSpec => {
    if (!("supply" in pin) || pin.supply === undefined) return pin
    if (pins[pin.supply]?.kind === "power") return pin
    // Every kind may go without a supply; only a pull-up needs one.
    const alone = { ...pin }
    delete alone.supply
    return alone.kind === "digitalIn" && alone.pull === "up" ? { ...alone, pull: "none" } : alone
  }
  return Object.fromEntries(Object.entries(pins).map(([k, p]) => [k, fed(p)]))
}

export function removePin(draft: ChipDraft, key: string): ChipDraft {
  const pins = without(draft.chip.pins, key) as Chip["pins"]
  return withPins(
    draft,
    unfed(pins),
    draft.ports.filter((p) => p.key !== key)
  )
}

export function setPin(draft: ChipDraft, key: string, pin: PinSpec): ChipDraft {
  return withPins(draft, { ...draft.chip.pins, [key]: pin }, draft.ports)
}

/** The same pin as another kind, with that kind's usual settings. */
export function setKind(draft: ChipDraft, key: string, kind: RowKind): ChipDraft {
  const others = without(draft.chip.pins, key) as Chip["pins"]
  const pins = isData(kind)
    ? others
    : { ...draft.chip.pins, [key]: newPin(kind, powerPins({ ...draft.chip, pins: others })[0]) }
  const ports = draft.ports.map((p) => (p.key === key ? portOf(key, p.name, kind) : p))
  return withPins(draft, unfed(pins), ports)
}

/** Renames a pin everywhere the chip names it; an unusable or taken name is made usable. */
export function renamePin(draft: ChipDraft, from: string, name: string): ChipDraft {
  const taken = new Set(draft.ports.map((p) => p.key).filter((k) => k !== from))
  const to = localKey(name, taken, "p")
  if (to === from) return draft
  const { [from]: before = from, ...was } = draft.was
  return { ...renamed(draft, from, to), was: { ...was, [to]: before } }
}

/** Whether a pin can play a template's role. */
export function fitsRole(draft: Pick<ChipDraft, "chip">, port: Port, use: TemplateRole["use"]) {
  const kind = rowKind(draft, port)
  if (use === "reads-volts" && kind === "power") return true
  if (use === "sets-amps") return kind === "currentSink"
  return kind === KIND_OF_USE[use] || kind === (use.startsWith("reads") ? "dataIn" : "dataOut")
}

/** Puts a template in charge: pins that fit take its roles, missing ones are added. */
export function applyTemplate(draft: ChipDraft, id: string): ChipDraft {
  const template = findTemplate(id)
  if (!template) return draft
  let next = draft
  const roles: Record<string, string> = {}
  for (const role of template.roles) {
    if (role.optional) continue
    const free = next.ports.filter(
      (p) => !Object.values(roles).includes(p.key) && fitsRole(next, p, role.use)
    )
    const pick = free.find((p) => p.key === role.port) ?? free[0]
    if (!pick) next = addPin(next, KIND_OF_USE[role.use] ?? "dataOut", role.port)
    roles[role.key] = pick?.key ?? next.ports.at(-1)?.key ?? role.port
  }
  const kept = new Map(draft.params.map((p) => [p.key, p.default]))
  const params = template.params.map((p) => ({ ...p, default: kept.get(p.key) ?? p.default }))
  return setLogic({ ...next, params }, { kind: "template", id, roles })
}

export const setLogic = (draft: ChipDraft, logic: ChipLogic): ChipDraft => ({
  ...draft,
  chip: { ...draft.chip, logic },
})

/** What the chip maker opens on: a powered chip whose output follows its input. */
export function starterChip(): ChipDraft {
  const empty: ChipDraft = {
    name: "Chip",
    ports: [],
    params: [],
    behaviour: "OUT = IN",
    chip: { pins: {}, logic: { kind: "program" } },
    was: {},
  }
  const kinds = ["power", "ground", "digitalIn", "digitalOut"] as const
  return kinds.reduce<ChipDraft>((d, kind) => addPin(d, kind), empty)
}

export const draftOf = (def: BlockDef & { chip: Chip }): ChipDraft => ({
  name: def.name,
  ports: def.ports,
  params: def.params,
  behaviour: def.behaviour ?? "",
  chip: def.chip,
  was: {},
})
