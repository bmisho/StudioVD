import type { Rigid } from "@/core/math/rigid"
import type { Vec3 } from "@/core/schema"
import { bendLimit, cableOverallMm, tightestBend } from "./cableBend"
import type { ClearPoint } from "./cableClearance"
import { easedCable } from "./cableEase"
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
  /** Whether it can lie there within its bend limit; null when too short to say. */
  bendOk: boolean | null
  issues: CableIssue[]
}

/**
 * Closer to a surface than this share of its radius, a cable that was already moved out of
 * every part has nowhere to go: it is squeezed between them.
 */
const SQUEEZED = 0.5
/** Under its limit by less than this share, a bend is within what the easing can tell. */
const SLACK = 0.1

/**
 * Checks a cable between `ends`: long enough for its route, room for it all the way between the
 * parts (`clear`) where it is drawn, and able to lie there without a bend tighter than its
 * limit (`easedCable`). Its ends, their straight leads and its waypoints lie on surfaces and
 * are not looked at for room. One that is too short is pulled taut, so its bends are not judged.
 */
export function checkCable(c: Cable, ends: readonly Rigid[], clear?: ClearPoint): CableCheck {
  const laid = cableLayout(c, ends)
  if (!laid) return { bendOk: null, issues: [] }
  const issues: CableIssue[] = []
  const short = cableStatus(c, ends)?.shortMm ?? 0
  const points = clear ? clearedCable(c, laid.points, ends, clear) : laid.points
  let bendOk: boolean | null = null
  if (short > 0.05) issues.push({ kind: "short", byMm: short })
  else {
    const limit = bendLimit(c).mm
    const least = limit * (1 - SLACK)
    const overall = cableOverallMm(c)
    const drawn = tightestBend(points, overall)
    const bend =
      drawn && drawn.insideMm < least
        ? tightestBend(easedCable(c, points, ends, limit, clear), overall)
        : drawn
    bendOk = !bend || bend.insideMm >= least
    if (bend && !bendOk)
      issues.push({ kind: "bend", insideMm: bend.insideMm, limitMm: limit, at: bend.at })
  }
  if (clear) {
    const pinned = cablePins(c, laid.points, ends)
    const at = points.find((p, i) => !pinned(i) && clear(p, cableRadiusMm(c) * SQUEEZED) !== null)
    if (at) issues.push({ kind: "pinch", at })
  }
  return { bendOk, issues }
}

/** The most a cable may need past its route is about two full turns at its limit. */
const TURNS = 2
const TRIES = 9

/** The shortest whole length tried, from its route up, that passes the checks, or null. */
export function lengthThatFits(
  c: Cable,
  ends: readonly Rigid[],
  clear?: ClearPoint
): number | null {
  const route = cableStatus(c, ends)?.routeMm ?? 0
  const turn = 2 * Math.PI * (bendLimit(c).mm + cableOverallMm(c) / 2)
  for (let i = 0; i < TRIES; i++) {
    const lengthMm = Math.ceil(route * 1.05 + (TURNS * turn * i) / (TRIES - 1))
    if (checkCable({ ...c, lengthMm }, ends, clear).issues.length === 0) return lengthMm
  }
  return null
}

const mm = (v: number) => `${Number(v.toFixed(1))} mm`

/** An issue in words. */
export function cableIssueText(issue: CableIssue): string {
  if (issue.kind === "short") return `too short by ${mm(issue.byMm)}`
  if (issue.kind === "pinch") return "pinched: there is no room for it between the parts"
  return `has to bend to ${mm(issue.insideMm)} inside, under its ${mm(issue.limitMm)} minimum`
}
