import type { Bounds } from "@/core/geometry/meshData"
import { add, scale, sub } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import type { AssemblyPlan, Leg } from "./plan"

/** How far out units stand from what they go onto, beyond clearing it: a share of their size. */
const GAP = 0.25

const shifted = (b: Bounds, by: Vec3): Bounds => ({ min: add(b.min, by), max: add(b.max, by) })

/** The nearest and farthest a box reaches along `d`. */
export function reach({ min, max }: Bounds, d: Vec3): [number, number] {
  let [lo, hi] = [0, 0]
  for (const k of [0, 1, 2] as const) {
    lo += Math.min(d[k] * min[k], d[k] * max[k])
    hi += Math.max(d[k] * min[k], d[k] * max[k])
  }
  return [lo, hi]
}

/** Whether box `a`, moved along `d` between two distances, can meet box `b`. */
export function inWay(a: Bounds, b: Bounds, d: Vec3, near = 0, far = Infinity): boolean {
  let [from, to] = [-Infinity, Infinity]
  for (const k of [0, 1, 2] as const) {
    if (Math.abs(d[k]) < 1e-9) {
      if (a.max[k] <= b.min[k] || a.min[k] >= b.max[k]) return false
      continue
    }
    const ts = [(b.min[k] - a.max[k]) / d[k], (b.max[k] - a.min[k]) / d[k]]
    from = Math.max(from, Math.min(...ts))
    to = Math.min(to, Math.max(...ts))
  }
  return from < to && to > near && from < far
}

/** Boxes this near slide along each other, mm. */
const TOUCH = 0.2
const grown = ({ min, max }: Bounds): Bounds => ({
  min: sub(min, [TOUCH, TOUCH, TOUCH]),
  max: add(max, [TOUCH, TOUCH, TOUCH]),
})

/** How far along `out` boxes go to clear others, and a share of their own depth besides. */
export function clearing(
  moving: readonly Bounds[],
  others: readonly Bounds[],
  out: Vec3,
  gap = GAP
): number {
  const reaches = moving.map((m) => reach(m, out))
  const [lo, hi] = [Math.min(...reaches.map((r) => r[0])), Math.max(...reaches.map((r) => r[1]))]
  const far = others
    .filter((o) => moving.some((m) => inWay(m, grown(o), out)))
    .map((o) => reach(o, out)[1])
  return Math.max(0, ...far.map((f) => f - lo)) + gap * (hi - lo)
}

export interface Explosion {
  /** Where each unit stands in the exploded view, from where it belongs. */
  offsets: ReadonlyMap<string, Vec3>
  /** Each step's way out, as long as it takes to clear what its units go onto. */
  travels: Leg[][]
}

/** How far a way of legs has got at `t` (0 to 1) of its length. */
function along(legs: readonly Leg[], t: number): Vec3 {
  let left = t * legs.reduce((s, l) => s + l.mm, 0)
  let at: Vec3 = [0, 0, 0]
  for (const { out, mm } of legs) {
    at = add(at, scale(out, Math.min(left, mm)))
    left = Math.max(0, left - mm)
  }
  return at
}

/**
 * The exploded view (PLAN 22.3): each step's units stand off along their own way out, far
 * enough to clear all that went before where that stands now. A sub-assembly's units keep
 * their distances and move off together.
 */
export function explosion(plan: AssemblyPlan, boxes: ReadonlyMap<string, Bounds>): Explosion {
  const offsets = new Map<string, Vec3>()
  const none: Vec3 = [0, 0, 0]
  const boxesAt = (ids: readonly string[], out: boolean) =>
    ids.flatMap((id) => {
      const b = boxes.get(id)
      return b ? [out ? shifted(b, offsets.get(id) ?? none) : b] : []
    })
  /** The legs with their lengths: the last goes on until it is clear. */
  const lengths = (legs: readonly Leg[], moving: readonly Bounds[], others: readonly Bounds[]) => {
    let at = none
    return legs.map(({ out, mm }) => {
      const from = moving.map((b) => shifted(b, at))
      const leg = { out, mm: Number.isFinite(mm) ? mm : clearing(from, others, out) }
      at = add(at, scale(out, leg.mm))
      return leg
    })
  }
  const travels = plan.steps.map(({ moves, legs, onto }) => {
    const away = lengths(legs, boxesAt(moves, true), boxesAt(onto, true))
    for (const id of moves) offsets.set(id, add(offsets.get(id) ?? none, along(away, 1)))
    return lengths(legs, boxesAt(moves, false), boxesAt(onto, false))
  })
  for (const id of plan.base) if (!offsets.has(id)) offsets.set(id, none)
  return { offsets, travels }
}

/**
 * Where units stand in step `index` with its units `t` of the way out (0 is in place), by id;
 * units that are not there yet are left out.
 */
export function placesAt(
  plan: AssemblyPlan,
  travels: readonly Leg[][],
  index: number,
  t: number
): Map<string, Vec3> {
  const out = new Map<string, Vec3>()
  const step = plan.steps[index]
  if (!step) return out
  for (const id of step.onto) out.set(id, [0, 0, 0])
  for (const id of step.moves) out.set(id, along(travels[index] ?? [], t))
  return out
}
