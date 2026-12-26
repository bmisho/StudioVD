import type { BlockDef } from "@/core/schema"
import { isDriven, type ChipLogic } from "@/core/schema/chip"
import { MAX_BEHAVIOUR_CHARS } from "@/core/schema/schematic"
import { CLOCK_NAMES } from "../expr/check"
import { ExprError } from "../expr/lexer"
import { parseProgram } from "../expr/parser"
import { MachineError, machineProgram } from "./machine"
import { findTemplate } from "./templates"

export type Compiled = { behaviour: string } | { problem: string }

/** The ports a chip's program sets: driven pins and data or light outputs. */
export const outputKeys = (def: Pick<BlockDef, "ports" | "chip">): string[] =>
  def.ports.filter((p) => p.direction === "out" || isDriven(def.chip, p.key)).map((p) => p.key)

/**
 * The program a chip's logic stands for (PLAN 17.8). A written program, or a template this
 * StudioVD does not know, keeps the program the chip has.
 */
export function compileLogic(
  logic: ChipLogic,
  def: Pick<BlockDef, "ports" | "chip" | "behaviour">
): Compiled {
  const keep = { behaviour: def.behaviour ?? "" }
  if (logic.kind === "program") return keep
  const keys = new Set(def.ports.map((p) => p.key))
  let behaviour: string
  if (logic.kind === "machine") {
    try {
      behaviour = machineProgram(logic, outputKeys(def))
    } catch (e) {
      if (!(e instanceof MachineError)) throw e
      return { problem: e.message }
    }
  } else {
    const template = findTemplate(logic.id)
    if (!template) return keep
    const port = (role: string) => {
      const key = Object.hasOwn(logic.roles, role) ? (logic.roles[role] ?? "") : ""
      return keys.has(key) ? key : ""
    }
    const missing = template.roles.find((r) => !r.optional && port(r.key) === "")
    if (missing) return { problem: `Choose the pin for ${missing.name}` }
    behaviour = template.program(port).join("\n")
  }
  if (behaviour.length > MAX_BEHAVIOUR_CHARS)
    return { problem: `The table makes a program over ${MAX_BEHAVIOUR_CHARS} characters` }
  const clash = clashOf(behaviour, def)
  return clash === null ? { behaviour } : { problem: clash }
}

/** A pin named like something the generated program sets or reads for itself, or a limit. */
function clashOf(behaviour: string, def: Pick<BlockDef, "ports" | "chip">): string | null {
  const outputs = new Set(outputKeys(def))
  const names = new Set(def.ports.map((p) => p.key))
  const rename = (name: string) => `The program uses the name "${name}" itself: rename that pin`
  const clock = CLOCK_NAMES.find((n) => names.has(n))
  if (clock) return rename(clock)
  try {
    const set = new Set<string>()
    for (const { target } of parseProgram(behaviour).statements) {
      if ((names.has(target) && !outputs.has(target)) || set.has(target)) return rename(target)
      set.add(target)
    }
    return null
  } catch (e) {
    if (!(e instanceof ExprError)) throw e
    return `The table is too large for one chip (${e.message})`
  }
}
