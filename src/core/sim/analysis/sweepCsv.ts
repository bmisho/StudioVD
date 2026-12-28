import { csvText } from "@/core/util/csv"
import type { Sweep } from "./sweep"

/** A sweep as a spreadsheet: one row per point, its verdict and why (PLAN 19.6). */
export const sweepCsv = (sweep: Sweep, axisNames: readonly string[]): string =>
  csvText([
    [...axisNames, "Result", "Supplied (W)", "Findings"],
    ...sweep.points.map((p) => [
      ...p.values,
      p.verdict,
      Number(p.supplied.toPrecision(9)),
      p.reasons.join(" "),
    ]),
  ])
