import type { BlockDef } from "@/core/schema"
import type { Program } from "../../expr/ast"
import { runProgram, type Value } from "../../expr/evaluate"
import { ExprError } from "../../expr/lexer"
import { parseProgram } from "../../expr/parser"
import { asNumber, type Behaviour, type Diagnostic, type Instance, type Reader } from "../types"

// Running a block's program (PLAN 11.5, 17.8), shared by black boxes, boards and chips.
// What `prev` reads is frozen within a solve: the values of the last evaluation are kept
// aside and committed to `state` once the step is done. In a Time run that is `advance`; in a
// steady solve it is `settle`, so each change to the circuit is one step (a latch flips once
// per press) and a state machine moves on until no transition fires.

const parsed = new WeakMap<BlockDef, Program | ExprError>()

function programOf(def: BlockDef): Program | ExprError {
  let p = parsed.get(def)
  if (!p) {
    try {
      p = parseProgram(def.behaviour ?? "")
    } catch (e) {
      if (!(e instanceof ExprError)) throw e
      p = e
    }
    parsed.set(def, p)
  }
  return p
}

const problem = (message: string): Omit<Diagnostic, "nodes"> => ({
  code: "program",
  severity: "error",
  message,
})

/** Where a remembered name lives in the instance's `state`. */
const MEMORY = "prev:"

const same = (a: unknown, b: Value) =>
  a === b ||
  (typeof a === "number" &&
    typeof b === "number" &&
    Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)))

export interface ProgramHooks {
  /** Puts what the program reads at the block's terminals into `values`. */
  read: (c: Instance, r: Reader, values: Map<string, Value>) => void
  /** The key a value the program set is handed on under, or null to keep it inside. */
  hand: (name: string) => string | null
  /** Names read at terminals to remember as well (a digital input's level). */
  remember?: readonly string[]
}

type Core = Pick<Behaviour, "evaluate" | "settle" | "advance"> & Required<Pick<Behaviour, "check">>

export function programCore(def: BlockDef, hooks: ProgramHooks): Core {
  const program = programOf(def)
  const inputs = def.ports.filter((p) => p.direction === "in")
  const failed = program instanceof ExprError
  const remembered = [
    ...new Set([...(failed ? [] : program.remembered), ...(hooks.remember ?? [])]),
  ]
  const pending = new WeakMap<Instance, Map<string, Value>>()
  const commit = (c: Instance): boolean => {
    let changed = false
    for (const [name, v] of pending.get(c) ?? [])
      if (!same(c.state[MEMORY + name], v)) {
        c.state[MEMORY + name] = v
        changed = true
      }
    return changed
  }
  return {
    evaluate: (c, r) => {
      const values = new Map<string, Value>([
        ["time", c.clock?.time ?? 0],
        ["dt", c.clock?.dt ?? 0],
      ])
      for (const [key, v] of Object.entries(c.params))
        if (typeof v === "number" || typeof v === "boolean") values.set(key, v)
      for (const p of inputs) {
        const v = r.input(p.key)
        values.set(p.key, typeof v === "boolean" ? v : asNumber(v))
      }
      hooks.read(c, r, values)
      const memory = new Map<string, Value>()
      for (const name of remembered) {
        const v = c.state[MEMORY + name]
        if (typeof v === "number" || typeof v === "boolean") memory.set(name, v)
      }
      const out: Record<string, Value> = {}
      let set: ReadonlyMap<string, Value> = new Map()
      if (!failed)
        try {
          set = runProgram(program, values, memory)
          delete c.state.error
          for (const [name, v] of set) {
            const key = hooks.hand(name)
            if (key !== null) out[key] = v
          }
        } catch (e) {
          if (!(e instanceof ExprError)) throw e
          c.state.error = e.message
        }
      const next = new Map<string, Value>()
      for (const name of remembered) {
        const v = set.get(name) ?? values.get(name)
        if (v !== undefined) next.set(name, v)
      }
      pending.set(c, next)
      return out
    },
    ...(remembered.length > 0
      ? {
          settle: (c: Instance) => c.clock === undefined && commit(c),
          advance: (c: Instance) => void commit(c),
        }
      : {}),
    check: (c) => {
      if (failed) return [problem(`${c.label}: ${program.message}`)]
      return typeof c.state.error === "string" ? [problem(`${c.label}: ${c.state.error}`)] : []
    },
  }
}

/** What a digital input was at the last step, for the band between its thresholds. */
export const levelBefore = (c: Instance, key: string): boolean => c.state[MEMORY + key] === true
