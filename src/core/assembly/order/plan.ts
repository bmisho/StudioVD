import { scale } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import type { AssemblyUnit } from "./units"

/** A straight move: so far along a unit direction, mm; Infinity until it is clear of the rest. */
export interface Leg {
  out: Vec3
  mm: number
}

/** A move that puts units in place, all of them at once. */
export interface AssemblyStep {
  moves: string[]
  /** The way out, one leg or two: they go in the other way round. */
  legs: Leg[]
  /** What is already there when they go in; for a sub-assembly built apart, only its own. */
  onto: string[]
}

export interface AssemblyPlan {
  /** What everything else goes onto: the largest grounded unit, else the largest. */
  base: string[]
  /** In the order of assembly. */
  steps: AssemblyStep[]
  /** Units no move frees, alone or together, and what holds each. */
  stuck: { unit: string; by: string[] }[]
}

export interface PlanQueries {
  size: (unit: AssemblyUnit) => number
  /** How far `unit` reaches along a direction, mm. */
  depth: (unit: AssemblyUnit, along: Vec3) => number
  /** How far `unit` goes along `out` until it is clear of the others. */
  travel: (unit: AssemblyUnit, others: readonly AssemblyUnit[], out: Vec3) => number
  /** Whether `a` cannot make `leg` because of `b`, having first moved by `from`. */
  blocks: (a: AssemblyUnit, b: AssemblyUnit, leg: Leg, from?: Vec3) => boolean
}

const away = (out: Vec3): Leg => ({ out, mm: Infinity })
type Off = Pick<AssemblyStep, "legs"> & { moves: Set<AssemblyUnit> }

/**
 * An order of assembly (PLAN 22.2), found by taking the assembly apart: again and again the
 * smallest unit that comes out goes, and when none comes out alone, the smallest group that
 * comes out together, which is then an assembly of its own. What is taken off last goes on
 * first. A unit comes out along one straight line, the shortest that is free, or by two: out of
 * its hole first, then away. Yields between queries, which can be slow.
 */
export function* assemblyPlan(
  units: readonly AssemblyUnit[],
  queries: PlanQueries
): Generator<number, AssemblyPlan> {
  const { size, depth, travel, blocks } = queries
  const bySize = [...units].sort((a, b) => size(a) - size(b))
  const largest = bySize.filter((u) => u.grounded).at(-1) ?? bySize.at(-1)
  const base = largest ? [largest] : []
  const total = Math.max(units.length - base.length, 1)
  const placed = { n: 0 }
  const stuck: AssemblyPlan["stuck"] = []
  /** What is left of a part of the assembly, but for what stays, is stuck. */
  const hold = (left: readonly AssemblyUnit[], stays: readonly AssemblyUnit[]) => {
    for (const u of left) {
      if (stays.includes(u)) continue
      const by = left.filter((o) => o !== u && u.directions.some((d) => blocks(u, o, away(d))))
      stuck.push({ unit: u.id, by: by.map((o) => o.id) })
    }
  }

  function* takeApart(
    all: readonly AssemblyUnit[],
    stays: ReadonlySet<AssemblyUnit>
  ): Generator<number, { steps: AssemblyStep[]; left: AssemblyUnit[] }> {
    let left = [...all]
    const off: AssemblyStep[][] = []
    for (;;) {
      const loose = left.filter((u) => !stays.has(u))
      const found =
        (yield* alone(left, loose)) ??
        (yield* twice(left, loose)) ??
        (yield* group(left, loose, stays))
      if (!found) break
      const { moves, legs } = found
      left = left.filter((u) => !moves.has(u))
      const step = { moves: [...moves].map((u) => u.id), legs, onto: left.map((u) => u.id) }
      // A group that leaves together is put together first, onto its largest unit.
      const heart = moves.size > 1 ? all.filter((u) => moves.has(u)).at(-1) : undefined
      const inner = heart
        ? yield* takeApart(all.filter((u) => moves.has(u)), new Set([heart])) // prettier-ignore
        : null
      if (inner && heart) hold(inner.left, [heart])
      off.push([...(inner?.steps ?? []), step])
      placed.n += moves.size
    }
    return { steps: off.reverse().flat(), left }
  }
  const progress = () => Math.min(placed.n / total, 1)

  /** The smallest unit that goes in one line, the shortest way. */
  function* alone(left: AssemblyUnit[], loose: AssemblyUnit[]): Generator<number, Off | null> {
    for (const unit of loose) {
      const others = left.filter((o) => o !== unit)
      let best: { out: Vec3; far: number } | null = null
      for (const out of unit.directions) {
        yield progress()
        if (others.some((o) => blocks(unit, o, away(out)))) continue
        const far = travel(unit, others, out)
        if (!best || far < best.far - 1e-6) best = { out, far }
      }
      if (best) return { moves: new Set([unit]), legs: [away(best.out)] }
    }
    return null
  }

  /** The smallest that goes in two: along a mate by its own depth, then any way. */
  function* twice(left: AssemblyUnit[], loose: AssemblyUnit[]): Generator<number, Off | null> {
    for (const unit of loose) {
      const others = left.filter((o) => o !== unit)
      for (const axis of unit.joined.map((j) => j.axis))
        for (const out of [axis, scale(axis, -1)]) {
          yield progress()
          const first = { out, mm: depth(unit, out) }
          if (others.some((o) => blocks(unit, o, first))) continue
          const from = scale(out, first.mm)
          for (const then of unit.directions) {
            yield progress()
            if (!others.some((o) => blocks(unit, o, away(then), from)))
              return { moves: new Set([unit]), legs: [first, away(then)] }
          }
        }
    }
    return null
  }

  /** The smallest group that goes together in one line. */
  function* group(
    left: AssemblyUnit[],
    loose: AssemblyUnit[],
    stays: ReadonlySet<AssemblyUnit>
  ): Generator<number, Off | null> {
    let best: Off | null = null
    for (const unit of loose)
      for (const out of unit.directions) {
        yield progress()
        const moves = new Set([unit])
        // What is in the way goes too, and what is in the way of that.
        for (const u of moves) {
          for (const other of left)
            if (!moves.has(other) && blocks(u, other, away(out))) moves.add(other)
          if ((best && moves.size >= best.moves.size) || [...moves].some((m) => stays.has(m))) break
        }
        if ([...moves].some((m) => stays.has(m))) continue
        if (!best || moves.size < best.moves.size) best = { moves, legs: [away(out)] }
      }
    return best
  }

  const { steps, left } = yield* takeApart(bySize, new Set(base))
  hold(left, base)
  return { base: base.map((u) => u.id), steps, stuck }
}
