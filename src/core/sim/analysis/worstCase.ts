import { simulate, type Previous } from "../engine/simulate"
import type { SimResult } from "../engine/results"
import type { Diagnostic } from "../engine/types"

type Doc = Parameters<typeof simulate>[0]

/** Findings that only say the worst case is what it is. */
const PREMISE = new Set(["stalled", "back-driven", "runaway"])

export interface WorstCase {
  result: SimResult
  /** What goes wrong only then. */
  onlyThen: Diagnostic[]
}

const key = (d: Diagnostic) => `${d.code}|${[...d.nodes].sort().join(",")}`

/**
 * The worst case (PLAN 19.4): the same circuit, driven as it is now, with every motor and servo
 * held still. A block that is switched off now stays off; pumps and fans keep their rated curve
 * (their stall current is not known).
 */
export function worstCase(doc: Doc, now: SimResult, previous: Previous = {}): WorstCase {
  const result = simulate(doc, { ...previous, state: now.state, stalled: true })
  const had = new Set(now.diagnostics.map(key))
  return {
    result,
    onlyThen: result.diagnostics.filter((d) => !had.has(key(d)) && !PREMISE.has(d.code)),
  }
}
