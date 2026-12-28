import type { MachineLogic } from "@/core/schema/chip"
import { ExprError } from "../expr/lexer"
import { parseProgram } from "../expr/parser"

// A state-machine table (PLAN 17.8) as program lines. `state` is the state's index and
// `t_state` how long it has been there (0 at the first step, hence the start of -dt); both are remembered from step to step.

/** One expression, or why it is not one (a table cell cannot smuggle in more lines). */
function expression(text: string, where: string): string {
  const source = text.trim()
  if (source === "" || /[\n;#]/.test(source))
    throw new MachineError(`${where}: ${source === "" ? "is empty" : "takes one expression"}`)
  try {
    parseProgram(`x = ${source}`)
  } catch (e) {
    if (!(e instanceof ExprError)) throw e
    throw new MachineError(`${where}: ${e.message.replace(/^Line \d+, column \d+: /, "")}`)
  }
  return source
}

/** A table that cannot be a program, said with the row it is in. */
export class MachineError extends Error {}

/** `was == 0 ? a : was == 1 ? b : c`, the last case left as the fallback. */
const chain = (cases: readonly (readonly [string, string])[], otherwise: string) =>
  cases.reduceRight((rest, [test, value]) => `${test} ? ${value} : ${rest}`, otherwise)

/** The program of a table; `outputs` are the ports it sets. Throws `MachineError`. */
export function machineProgram(
  { states, transitions }: MachineLogic,
  outputs: readonly string[]
): string {
  const nameOf = (i: number) => states[i]?.name ?? `state ${i + 1}`
  const lines = ["was = prev(state, 0)"]
  // One line per state that can be left keeps the nesting shallow.
  const leaving = states.flatMap((_, from) => {
    const rows = transitions.filter((t) => t.from === from)
    if (rows.length === 0) return []
    const cases = rows.map((t) => {
      const when = expression(t.when, `${nameOf(from)} to ${nameOf(t.to)}`)
      const after =
        t.after !== undefined && t.after > 0
          ? ` && prev(t_state, -dt) + dt >= ${t.after} - dt / 1000`
          : ""
      return [`(${when})${after}`, String(t.to)] as const
    })
    lines.push(`from${from} = ${chain(cases, String(from))}`)
    return [[`was == ${from}`, `from${from}`] as const]
  })
  lines.push(`state = ${chain(leaving, "was")}`)
  lines.push("t_state = state == was ? prev(t_state, -dt) + dt : 0")
  for (const key of outputs) {
    const cases = states.flatMap((s, i) => {
      const text = Object.hasOwn(s.outputs, key) ? (s.outputs[key] ?? "").trim() : ""
      return text === ""
        ? []
        : [[`state == ${i}`, `(${expression(text, `${s.name}, ${key}`)})`] as const]
    })
    lines.push(`${key} = ${chain(cases, "0")}`)
  }
  return lines.join("\n")
}
