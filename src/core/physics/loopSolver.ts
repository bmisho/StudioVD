import { compose, IDENTITY_RIGID, type Rigid } from "@/core/math/rigid"
import { psdNullSpace } from "@/core/math/nullSpace"
import type { MateId } from "@/core/schema"
import { matrix, solveInPlace } from "@/core/sim/engine/lu"
import { freedomOf, gapAt, linkMotion, type Linkage, type TreeLink } from "./linkage"
import { takingPart } from "./linkageLoops"
import type { PhysicsJointModel, PhysicsModel } from "./modelTypes"

// Linkages (PLAN 21.1): the joints that share a loop with the one being moved are found by
// Newton's method on what is left open at the loops, a small step at a time from the design
// pose, so a linkage stays on the branch it was assembled on.

/** The coordinates of the joints that move, from the design pose, by mate. */
export type Coordinates = ReadonlyMap<MateId, readonly number[]>

export interface LoopSolver {
  /** The joints solved for. */
  follows: ReadonlySet<MateId>
  /** As far towards `delta` as the linkage goes. */
  reach: (delta: number) => number
  at: (delta: number) => Coordinates
}

/** Gaps under this share of the linkage's size are closed, */
const CLOSED = 1e-10
/** and these too when no step makes them smaller: axes fitted to a mesh are not quite parallel. */
const PLAY = 5e-6
const STILL = 1e-9
const MAX_ROUNDS = 25
/** Largest step of the driven joint, rad (a slide: the same share of the size), and smallest. */
const STEP = 0.05
const LEAST_STEP = 1e-5
/** A linkage that cannot get this far either way is locked: a flat triangle gives a little. */
const LOCKED = 1e-2
/** A joint that turns more than this in one step has jumped to another branch. */
const JUMP = 0.5
/** Singular values under this are ways to move, not rounding. */
const FREE = 1e-6

interface Unknown {
  link: TreeLink
  /** Where its coordinates start in the unknowns. */
  first: number
}
interface State {
  delta: number
  y: Float64Array
}

export function loopSolver(
  model: PhysicsModel,
  { links, closing, node }: Linkage,
  rates: ReadonlyMap<MateId, number>,
  turns: boolean
): { ok: true; solver: LoopSolver } | { ok: false; reason: "coupledLoop" | "locked" | "loose" } {
  const taking = takingPart(model, { links, closing, node }, rates)
  if (!taking) return { ok: false, reason: "coupledLoop" }
  const { active, used, gears, linkOf } = taking

  const unknowns: Unknown[] = []
  let n = 0
  for (const link of links) {
    if (!active.has(link) || rates.has(link.joint.mateId)) continue
    unknowns.push({ link, first: n })
    n += freedomOf(link.joint)
  }
  const follows = new Set([
    ...unknowns.map((u) => u.link.joint.mateId),
    ...[...used].map((j) => j.mateId),
  ])
  // Turns count as arc lengths at the linkage's size, so all unknowns and gaps are in mm.
  const joints = [...active].map((l) => l.joint).concat([...used])
  const span = [0, 1, 2].map((k) => {
    const v = joints.map((j) => j.pointMm[k] ?? 0)
    return Math.max(...v) - Math.min(...v)
  })
  const size = Math.max(Math.hypot(...span), 1)
  const scaleOf = (j: PhysicsJointModel) => (j.type === "prismatic" ? 1 : size)

  const coordinates = ({ delta, y }: State): Coordinates => {
    const out = new Map<MateId, readonly number[]>()
    for (const [id, rate] of rates) out.set(id, [delta * rate])
    for (const { link, first } of unknowns) {
      const s = scaleOf(link.joint)
      out.set(
        link.joint.mateId,
        Array.from(y.subarray(first, first + freedomOf(link.joint)), (v) => v / s)
      )
    }
    return out
  }
  const gaps = (state: State): number[] => {
    const x = coordinates(state)
    const at = new Map<string, Rigid>()
    for (const l of links) {
      const own = x.get(l.joint.mateId)
      const carried = at.get(l.parent) ?? IDENTITY_RIGID
      at.set(l.child, own ? compose(carried, linkMotion(l, own)) : carried)
    }
    const of = (id: PhysicsJointModel["bodyA"]) => at.get(node(id)) ?? IDENTITY_RIGID
    const open = [...used].flatMap((j) => gapAt(j, of(j.bodyA), of(j.bodyB), size))
    for (const c of gears) {
      const [a, b, l] = [x.get(c.mateA)?.[0], x.get(c.mateB)?.[0], linkOf.get(c.mateB)]
      if (a !== undefined && b !== undefined && l) open.push((b - c.ratio * a) * scaleOf(l.joint))
    }
    return open
  }
  /** JᵀJ and −Jᵀr by differences: the gaps are exact, so first differences do. */
  const normal = (state: State, r: readonly number[]) => {
    const h = 1e-6 * size
    const columns = Array.from({ length: n }, (_, k) => {
      const y = Float64Array.from(state.y)
      y[k] = (y[k] ?? 0) + h
      const moved = gaps({ delta: state.delta, y })
      return moved.map((v, i) => (v - (r[i] ?? 0)) / h)
    })
    const gram = new Float64Array(n * n)
    const right = new Float64Array(n)
    const dot = (u: readonly number[], v: readonly number[]) =>
      u.reduce((s, a, i) => s + a * (v[i] ?? 0), 0)
    columns.forEach((a, i) => {
      right[i] = -dot(a, r)
      columns.forEach((b, k) => (gram[i * n + k] = dot(a, b)))
    })
    return { gram, right }
  }
  const solve = (guess: State): State | null => {
    const state = { delta: guess.delta, y: Float64Array.from(guess.y) }
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const r = gaps(state)
      if (Math.hypot(...r) <= CLOSED * size) return state
      const { gram, right } = normal(state, r)
      const m = matrix(n)
      m.a.set(gram)
      // A trace of damping: a spare way to move (a rod spinning on its ball ends) stays still.
      for (let i = 0; i < n; i++) m.a[i * n + i] = (m.a[i * n + i] ?? 0) + 1e-9
      if (solveInPlace(m, right) >= 0) return null
      for (let i = 0; i < n; i++) state.y[i] = (state.y[i] ?? 0) + (right[i] ?? 0)
      if (Math.hypot(...right) <= STILL * size && Math.hypot(...gaps(state)) <= PLAY * size)
        return state
    }
    return null
  }

  const start: State = { delta: 0, y: new Float64Array(n) }
  const most = turns ? STEP : STEP * size
  const least = turns ? LEAST_STEP : LEAST_STEP * size
  /** States found each way from the design pose, in order, and where each way ends. */
  const sides = { up: [start], down: [start] }
  const ends = { up: Infinity, down: Infinity }

  const walk = (delta: number): State => {
    if (n === 0 && used.size === 0) return { ...start, delta }
    const side = delta < 0 ? "down" : "up"
    const way = delta < 0 ? -1 : 1
    const goal = Math.min(Math.abs(delta), ends[side])
    const found = sides[side]
    let last = found.at(-1) ?? start
    let step = most
    while (Math.abs(last.delta) < goal && ends[side] === Infinity) {
      const to = way * Math.min(Math.abs(last.delta) + step, Math.max(goal, least))
      const next = advance(found, last, to)
      if (next) {
        found.push(next)
        last = next
        step = Math.min(most, step * 2)
      } else if (step <= least) ends[side] = Math.abs(last.delta)
      else step = Math.max(step / 2, least)
    }
    if (Math.abs(delta) >= Math.abs(last.delta)) return last
    // Between two states already found: from what lies between them.
    const k = found.findIndex((s) => Math.abs(s.delta) >= Math.abs(delta))
    const [low, high] = [found[k - 1] ?? start, found[k] ?? start]
    if (high.delta === delta || k < 1) return high
    const f = (delta - low.delta) / (high.delta - low.delta)
    const y = low.y.map((v, i) => v + f * ((high.y[i] ?? v) - v))
    return solve({ delta, y }) ?? { delta, y }
  }
  /** One step on, from where the last two point. */
  const advance = (found: readonly State[], last: State, to: number): State | null => {
    const before = found.at(-2)
    const run = before ? last.delta - before.delta : 0
    const y = Float64Array.from(last.y, (v, i) =>
      before && run !== 0 ? v + ((v - (before.y[i] ?? v)) * (to - last.delta)) / run : v
    )
    const next = solve({ delta: to, y })
    if (!next) return null
    const jump = Math.max(0, ...next.y.map((v, i) => Math.abs(v - (last.y[i] ?? 0))))
    return jump > JUMP * size ? null : next
  }

  if (n > 0 || used.size > 0) {
    const little = LOCKED * (turns ? 1 : size)
    const ways = [walk(little), walk(-little)]
    if (ways.every((s) => Math.abs(s.delta) < little)) return { ok: false, reason: "locked" }
    if (ways.every(isLoose)) return { ok: false, reason: "loose" }
  }
  return {
    ok: true,
    solver: { follows, reach: (d) => walk(d).delta, at: (d) => coordinates(walk(d)) },
  }

  /** Whether a joint other than a ball joint can still move with the driven one held. */
  function isLoose(state: State): boolean {
    const { gram } = normal(state, gaps(state))
    const { basis } = psdNullSpace(gram, n, FREE * FREE)
    return basis.some((v) =>
      unknowns.some((u) => u.link.joint.type !== "spherical" && Math.abs(v[u.first] ?? 0) > FREE)
    )
  }
}
