import { add, length, scale, sub } from "@/core/math/vec3"
import type { Rigid } from "@/core/math/rigid"
import type { Vec3 } from "@/core/schema"
import { cableOverallMm, tightestBend } from "./cableBend"
import type { ClearPoint } from "./cableClearance"
import { cableRadiusMm, type Cable } from "./cableMesh"
import { polylineLength } from "./cableRoute"

// The drawn centreline shows where spare length goes, not how a stiff wire settles: it can kink
// where a real one would not. So the bend check asks what a wire can do (PLAN 20.5): with its
// ends, leads and waypoints held, its cut length and the parts in the way, can it lie without
// bending tighter than its limit? Positions are relaxed against those constraints in turn.

const ROUNDS = 2000
const MOMENTUM = 0.95
/** Segment lengths in turn, as shares of the bend radius: the shape first, then its detail. */
const LEVELS = [1, 1 / 3]
/** Rounds between two looks at whether it lies well already. */
const LOOK_EVERY = 20
/** Rounds between two looks at the parts: the costly constraint, and slow to change. */
const CLEAR_EVERY = 5
/** Nearer a surface than this share of its radius, it is in the part, not against it. */
const TOUCHING = 0.8
const MAX_POINTS = 160
/** Aims a little gentler than the limit, so what fits also measures as fitting. */
const AIM = 1.05
/** How far past the radius `ClearPoint` puts a point, mm: asked for that much less here. */
const CLEAR_MARGIN = 0.15

const ORIGIN: Vec3 = [0, 0, 0]

interface Line {
  p: Vec3[]
  fixed: boolean[]
  /** Length of each segment. */
  rest: number[]
}

/** The point at arc length `s` of `points`, whose running lengths are `run`. */
function along(points: readonly Vec3[], run: readonly number[], s: number): Vec3 {
  let i = 1
  while (i < points.length - 1 && (run[i] ?? 0) < s) i++
  const [a, b] = [points[i - 1] ?? ORIGIN, points[i] ?? ORIGIN]
  const [from, to] = [run[i - 1] ?? 0, run[i] ?? 0]
  return add(a, scale(sub(b, a), to > from ? Math.min(1, (s - from) / (to - from)) : 0))
}

/** The drawn line cut anew into even segments between what holds it. */
function lineOf(c: Cable, points: readonly Vec3[], ends: readonly Rigid[], step: number): Line {
  const run = [0]
  for (let i = 1; i < points.length; i++)
    run.push((run[i - 1] ?? 0) + polylineLength(points.slice(i - 1, i + 1)))
  const total = run.at(-1) ?? 0
  const lead = Math.min(c.leadMm, total / 2)
  const stops = [0, lead]
  let from = 0
  for (const w of ends.slice(1, -1)) {
    // In route order, so each is looked for past the one before.
    let best = from
    for (let i = from; i < points.length; i++)
      if (length(sub(points[i] ?? w.t, w.t)) < length(sub(points[best] ?? w.t, w.t))) best = i
    from = best
    stops.push(run[best] ?? 0)
  }
  stops.push(total - lead, total)
  const line: Line = { p: [points[0] ?? [0, 0, 0]], fixed: [true], rest: [] }
  const last = stops.length - 2
  let free = 0
  const isFree: boolean[] = []
  for (let k = 0; k <= last; k++) {
    const [a, b] = [stops[k] ?? 0, stops[k + 1] ?? 0]
    if (b - a < 1e-6) continue
    const held = lead > 0 && (k === 0 || k === last)
    const n = held ? 1 : Math.max(2, Math.ceil((b - a) / step))
    for (let i = 1; i <= n; i++) {
      line.p.push(along(points, run, a + ((b - a) * i) / n))
      line.fixed.push(held || i === n)
      line.rest.push((b - a) / n)
      isFree.push(!held)
      if (!held) free += (b - a) / n
    }
  }
  // Pushed round a part, the drawing can be longer than the wire is: here it is not.
  const wire = c.lengthMm - (total - free)
  const k = free > 0 && wire > 0 ? wire / free : 1
  line.rest = line.rest.map((r, i) => (isFree[i] ? r * k : r))
  return line
}

/** Moves the ends of `d` apart or together by their weights; a fixed one stays. */
function share(line: Line, moves: readonly (readonly [number, number])[], by: Vec3): void {
  // Each point moves by its weight, and the held ones' part goes to the others.
  const norm = moves.reduce((s, [i, w]) => s + (line.fixed[i] ? 0 : w * w), 0)
  if (norm === 0) return
  for (const [i, w] of moves) {
    const p = line.p[i]
    if (p && !line.fixed[i]) line.p[i] = add(p, scale(by, w / norm))
  }
}

function keepLength(line: Line, i: number): void {
  const [a, b, rest] = [line.p[i], line.p[i + 1], line.rest[i]]
  if (!a || !b || rest === undefined) return
  const d = sub(b, a)
  const now = length(d)
  if (now < 1e-9) return
  const off = scale(d, (rest - now) / now)
  share(
    line,
    [
      [i, -1],
      [i + 1, 1],
    ],
    off
  )
}

/** Whether a segment is part of a straight lead. */
const held = (line: Line, i: number) => Boolean(line.fixed[i] && line.fixed[i + 1])

/** Three points in a row, straightened until the arc through them is no tighter than `radius`. */
function keepBend(line: Line, i: number, radius: number): void {
  const [a, p, b] = [line.p[i - 1], line.p[i], line.p[i + 1]]
  const [u, v] = [line.rest[i - 1] ?? 0, line.rest[i] ?? 0]
  if (!a || !p || !b || u + v <= 0) return
  const f = u / (u + v)
  const off = sub(p, add(scale(a, 1 - f), scale(b, f)))
  const sag = length(off)
  // Of the turn at `p`, each side that curves takes its half; a straight lead takes none.
  const curved = (held(line, i - 1) ? 0 : u) + (held(line, i) ? 0 : v)
  const most = ((u * v) / (u + v)) * (curved / (2 * radius))
  if (sag <= most) return
  share(
    line,
    [
      [i - 1, f - 1],
      [i, 1],
      [i + 1, -f],
    ],
    scale(off, most / sag - 1)
  )
}

/**
 * The laid cable eased to bends no tighter than `insideMm` where that is possible. What is
 * left tighter in the returned line is forced by the length, the route or the parts.
 */
export function easedCable(
  c: Cable,
  points: readonly Vec3[],
  ends: readonly Rigid[],
  insideMm: number,
  clear?: ClearPoint
): Vec3[] {
  const overall = cableOverallMm(c)
  const radius = (insideMm + overall / 2) * AIM
  const total = polylineLength(points)
  if (points.length < 3 || total <= 0) return [...points]
  /** Eased enough: its bends, its length and the parts all allow it. */
  const lies = ({ p, fixed, rest }: Line) =>
    (tightestBend(p, overall)?.insideMm ?? Infinity) >= insideMm &&
    rest.every((r, i) => Math.abs(polylineLength(p.slice(i, i + 2)) - r) < 0.05 * r) &&
    !(clear && p.some((q, i) => !fixed[i] && clear(q, away * TOUCHING) !== null))
  const away = Math.max(cableRadiusMm(c) - CLEAR_MARGIN, 0)
  let shape = [...points]
  for (const level of LEVELS) {
    const step = Math.max(Math.min(radius * level, total / 12), total / MAX_POINTS)
    const line = lineOf(c, shape, ends, step)
    const n = line.p.length
    let before = line.p
    for (let round = 1; round <= ROUNDS; round++) {
      // Carried on by its own motion, a long cable settles in far fewer rounds.
      const now = line.p
      line.p = now.map((p, i) =>
        line.fixed[i] ? p : add(p, scale(sub(p, before[i] ?? p), MOMENTUM))
      )
      before = now
      if (clear && round % CLEAR_EVERY === 0)
        for (let i = 0; i < n; i++) {
          const p = line.p[i]
          const q = p && !line.fixed[i] ? clear(p, away) : null
          if (q) line.p[i] = q
        }
      // Both ways in turn, so the ends are treated alike.
      const back = round % 2 === 1
      for (let k = 1; k < n - 1; k++) keepBend(line, back ? n - 1 - k : k, radius)
      for (let k = 0; k < n - 1; k++) keepLength(line, back ? n - 2 - k : k)
      if (round % LOOK_EVERY === 0 && lies(line)) break
    }
    shape = line.p
  }
  return shape
}
