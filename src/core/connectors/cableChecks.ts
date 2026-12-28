import type { Rigid } from "@/core/math/rigid"
import type { Vec3 } from "@/core/schema"
import { bendLimit, cableOverallMm, tightestBend } from "./cableBend"
import type { ClearPoint } from "./cableClearance"
import {
  cableLayout,
  cablePins,
  cableRadiusMm,
  cableStatus,
  clearedCable,
  type Cable,
} from "./cableMesh"

/** Something wrong with where a cable runs (PLAN 20.5, 20.7). */
export type CableIssue =
  | { kind: "short"; byMm: number }
  | { kind: "bend"; insideMm: number; limitMm: number; at: Vec3 }
  | { kind: "pinch"; at: Vec3 }

export interface CableCheck {
  /** Inside radius of the tightest bend, mm; null when it runs straight. */
  tightestMm: number | null
  issues: CableIssue[]
}

/**
 * Closer to a surface than this share of its radius, a cable that was already moved out of
 * every part has nowhere to go: it is squeezed between them.
 */
const SQUEEZED = 0.5
/** A bend this share under its limit is rounding, not a bend. */
const SLACK = 0.01

/**
 * Checks a cable as it is drawn between `ends`: long enough for its route, no bend tighter than
 * its limit, and, given the parts (`clear`), room for it all the way. Its ends, their straight
 * leads and its waypoints lie on surfaces and are not looked at for room.
 */
export function checkCable(c: Cable, ends: readonly Rigid[], clear?: ClearPoint): CableCheck {
  const laid = cableLayout(c, ends)
  if (!laid) return { tightestMm: null, issues: [] }
  const issues: CableIssue[] = []
  const short = cableStatus(c, ends)?.shortMm ?? 0
  if (short > 0.05) issues.push({ kind: "short", byMm: short })
  const points = clear ? clearedCable(c, laid.points, ends, clear) : laid.points
  const bend = tightestBend(points, cableOverallMm(c))
  const limit = bendLimit(c).mm
  if (bend && bend.insideMm < limit * (1 - SLACK))
    issues.push({ kind: "bend", insideMm: bend.insideMm, limitMm: limit, at: bend.at })
  if (clear) {
    const pinned = cablePins(c, laid.points, ends)
    const at = points.find((p, i) => !pinned(i) && clear(p, cableRadiusMm(c) * SQUEEZED) !== null)
    if (at) issues.push({ kind: "pinch", at })
  }
  return { tightestMm: bend?.insideMm ?? null, issues }
}

const mm = (v: number) => `${Number(v.toFixed(1))} mm`

/** An issue in words. */
export function cableIssueText(issue: CableIssue): string {
  if (issue.kind === "short") return `too short by ${mm(issue.byMm)}`
  if (issue.kind === "pinch") return "pinched: there is no room for it between the parts"
  return `bends to ${mm(issue.insideMm)} inside, under its ${mm(issue.limitMm)} minimum`
}
