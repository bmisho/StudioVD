import type { ParamDef, SceneDocument } from "@/core/schema"
import { simulate } from "../engine/simulate"
import { NOTHING_INJECTED, type Injected } from "../engine/types"
import { paramValue } from "../params"
import { worstCase } from "./worstCase"

// Sweeps (PLAN 19.6): the same circuit solved over one or two parameters' values. Every point
// starts afresh, so its answer does not depend on the order; the document never changes.

type Doc = Pick<SceneDocument, "schematic" | "simulation">

export const SWEEP_LIMITS = { points: 2500, perAxis: 200 } as const

export interface SweepAxis {
  node: string
  param: string
  values: number[]
}

export interface SweepSpec {
  /** One or two; the second varies fastest. */
  axes: SweepAxis[]
  /** Within this share (0 to 1) of a limit counts as marginal; 0 looks for none. */
  margin: number
  /** Judge the worst case, with every motor and servo stalled. */
  stalled: boolean
}

export type Verdict = "pass" | "marginal" | "fail"

export interface SweepPoint {
  values: number[]
  verdict: Verdict
  /** What failed, or came close. */
  reasons: string[]
  /** W from every source. */
  supplied: number
}

export interface Sweep {
  spec: SweepSpec
  points: SweepPoint[]
}

/** `count` values from `from` to `to`, both included, without float noise. */
export function rangeValues(from: number, to: number, count: number): number[] {
  if (count <= 1) return [from]
  return Array.from({ length: count }, (_, i) =>
    Number((from + ((to - from) * i) / (count - 1)).toPrecision(12))
  )
}

/** Why a sweep cannot run, or null. */
export function sweepProblem(spec: SweepSpec, params: readonly (ParamDef | undefined)[]) {
  if (spec.axes.length < 1 || spec.axes.length > 2) return "Pick one or two parameters."
  const [a, b] = spec.axes
  if (a && b && a.node === b.node && a.param === b.param) return "Pick two different parameters."
  for (const [i, axis] of spec.axes.entries()) {
    const def = params[i]
    if (def?.kind !== "number") return "Pick a block and one of its number parameters."
    if (axis.values.length === 0) return `Give ${def.name} at least one value.`
    if (axis.values.length > SWEEP_LIMITS.perAxis)
      return `At most ${SWEEP_LIMITS.perAxis} values for one parameter.`
    const bad = axis.values.find((v) => paramValue(def, v) === null)
    if (bad !== undefined) return `${def.name} cannot be ${bad}.`
  }
  const points = spec.axes.reduce((n, x) => n * x.values.length, 1)
  return points > SWEEP_LIMITS.points
    ? `${points} points: a sweep solves at most ${SWEEP_LIMITS.points}.`
    : null
}

const withValues = (injected: Injected, axes: readonly SweepAxis[], values: readonly number[]) => {
  const params = { ...injected.params }
  axes.forEach((x, i) => {
    params[x.node] = { ...params[x.node], [x.param]: values[i] ?? NaN }
  })
  return { ...injected, params }
}

function solvePoint(doc: Doc, spec: SweepSpec, values: number[], injected: Injected): SweepPoint {
  const at = { injected: withValues(injected, spec.axes, values), margin: spec.margin }
  const now = simulate(doc, at)
  const judged = spec.stalled ? worstCase(doc, now, at).result : now
  // A current limit reached is only information while working, but here the load is not served.
  const failed = judged.diagnostics.filter(
    (d) => d.severity !== "info" || d.code === "current-limit"
  )
  const near = judged.near ?? []
  const verdict =
    failed.length > 0 || !judged.converged ? "fail" : near.length > 0 ? "marginal" : "pass"
  return {
    values,
    verdict,
    reasons: [...new Set((verdict === "fail" ? failed : near).map((d) => d.message))],
    supplied: judged.supplied,
  }
}

export function runSweep(doc: Doc, spec: SweepSpec, injected = NOTHING_INJECTED): Sweep {
  const [first, second] = spec.axes
  const points = (first?.values ?? []).flatMap((a) =>
    second ? second.values.map((b) => [a, b]) : [[a]]
  )
  return {
    spec,
    points: points
      .slice(0, SWEEP_LIMITS.points)
      .map((values) => solvePoint(doc, spec, values, injected)),
  }
}
