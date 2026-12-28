import type { SignalValue } from "./types"
import type { TimeRun } from "./timeRun"

/** One value over a time run: a block's output by `node/port`, its samples in order. */
export interface Trace {
  id: string
  node: string
  port: string
  values: number[]
}

/**
 * The numeric signal outputs of a run that change over it (Phase 17): a tank's level, a
 * timer's output. Constant ones (a setpoint) are left out; `want` narrows to some ports.
 */
export function tracesOf(run: TimeRun, want?: (port: string) => boolean): Trace[] {
  const ids = new Set<string>()
  for (const s of run.samples) for (const id of Object.keys(s.signals)) ids.add(id)
  const out: Trace[] = []
  for (const id of [...ids].sort()) {
    const [node = "", port = ""] = id.split("/")
    if (want && !want(port)) continue
    const values = run.samples.map((s) => numeric(s.signals[id]))
    if (values.some((v) => Number.isNaN(v))) continue
    if (Math.max(...values) - Math.min(...values) < 1e-12) continue
    out.push({ id, node, port, values })
  }
  return out
}

const numeric = (v: SignalValue | undefined): number =>
  typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : NaN

/**
 * The lowest and highest value each trace is drawn between: one range per unit, always
 * showing zero. Levels stay comparable with each other, and an on/off output beside them
 * (1 against a few hundredths of a metre) does not flatten them.
 */
export function plotRanges(
  traces: readonly Trace[],
  units: readonly string[]
): (readonly [lo: number, hi: number])[] {
  const byUnit = new Map<string, readonly [number, number]>()
  traces.forEach((t, k) => {
    const unit = units[k] ?? ""
    let [lo, hi] = byUnit.get(unit) ?? [0, 0]
    for (const v of t.values) {
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    byUnit.set(unit, [lo, hi])
  })
  return traces.map((_, k) => {
    const [lo, hi] = byUnit.get(units[k] ?? "") ?? [0, 0]
    return [lo, hi > lo ? hi : lo + 1]
  })
}
