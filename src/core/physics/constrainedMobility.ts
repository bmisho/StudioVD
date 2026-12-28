import { cross, normalize, sub } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"

// How a mechanism answers a push on one of its joints (PLAN 24.2). A push f on the bodies is
// shared by what holds them together, the rows C of joints and gears with C·v = 0: the bodies get
// f − Cᵀλ, where K·λ = C·M⁻¹·f and K = C·M⁻¹·Cᵀ. Applied that way it moves the joint as it would in
// reality and leaves nothing for the physics engine's joints to put right, loops included.

export interface MobileBody {
  /** 0 mass inverse and inertia inverse: fixed. */
  invMass: number
  /** World inverse inertia: xx, xy, xz, yy, yz, zz. */
  invInertia: readonly [number, number, number, number, number, number]
  com: Vec3
}

export interface MobileJoint {
  a: number
  b: number
  type: "revolute" | "prismatic" | "spherical"
  point: Vec3
  axis: Vec3
}

/** Coordinate b moves `ratio` times coordinate a (indices into the joints). */
export interface MobileCoupling {
  a: number
  b: number
  ratio: number
}

/**
 * Rows that add less than this to those before them are left out. In a tree of joints none do. A
 * loop holds some things twice over (all its axes parallel, say), and parts that are a hair out of
 * line make those rows look like new ones that would lock it: up to about half a degree of that
 * (sin² θ) is let pass.
 */
const REDUNDANT = 1e-12
const REDUNDANT_IN_LOOP = 1e-4

/** Six numbers per body: along x, y, z and about them (force and torque, or velocities). */
type Row = Float64Array

function rowOf(
  n: number,
  j: MobileJoint,
  bodies: readonly MobileBody[],
  d: Vec3,
  turning: boolean
) {
  const row = new Float64Array(6 * n)
  for (const [body, sign] of [[j.a, -1] as const, [j.b, 1] as const]) {
    const com = bodies[body]?.com
    if (!com) continue
    const angular = turning ? d : cross(sub(j.point, com), d)
    for (let k = 0; k < 3; k++) {
      if (!turning) row[6 * body + k] = sign * (d[k] ?? 0)
      row[6 * body + 3 + k] = sign * (angular[k] ?? 0)
    }
  }
  return row
}

function across(axis: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(axis[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]
  const u = normalize(cross(axis, helper))
  return [u, cross(axis, u)]
}

const XYZ: Vec3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]

function heldRows(n: number, j: MobileJoint, bodies: readonly MobileBody[]): Row[] {
  const [u, w] = across(j.axis)
  const line = (d: Vec3) => rowOf(n, j, bodies, d, false)
  const turn = (d: Vec3) => rowOf(n, j, bodies, d, true)
  if (j.type === "spherical") return XYZ.map(line)
  if (j.type === "revolute") return [...XYZ.map(line), turn(u), turn(w)]
  return [line(u), line(w), ...XYZ.map(turn)]
}

/** M⁻¹·x, body by body. */
function moved(bodies: readonly MobileBody[], x: Row): Row {
  const y = new Float64Array(x.length)
  bodies.forEach((b, i) => {
    const o = 6 * i
    const [xx, xy, xz, yy, yz, zz] = b.invInertia
    const [a, c, d] = [x[o + 3] ?? 0, x[o + 4] ?? 0, x[o + 5] ?? 0]
    for (let k = 0; k < 3; k++) y[o + k] = b.invMass * (x[o + k] ?? 0)
    y[o + 3] = xx * a + xy * c + xz * d
    y[o + 4] = xy * a + yy * c + yz * d
    y[o + 5] = xz * a + yz * c + zz * d
  })
  return y
}

const along = (a: Row, b: Row) => {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += (a[i] ?? 0) * (b[i] ?? 0)
  return sum
}

/** `held`'s rows made square to each other in M⁻¹ (Gram-Schmidt), with what each leaves. */
function independent(bodies: readonly MobileBody[], held: readonly (readonly [Row, number])[]) {
  const kept: { row: Row; y: Row; left: number }[] = []
  for (const [row, least] of held) {
    const free = along(row, moved(bodies, row))
    for (const k of kept) take(row, k, along(k.y, row) / k.left)
    const y = moved(bodies, row)
    const left = along(row, y)
    if (left > least * free) kept.push({ row, y, left })
  }
  return kept
}

function take(from: Row, k: { row: Row }, f: number): void {
  if (f === 0) return
  for (let i = 0; i < from.length; i++) from[i] = (from[i] ?? 0) - f * (k.row[i] ?? 0)
}

/** The joints that close loops: their bodies hold together (or stand still) without them. */
function closing(bodies: readonly MobileBody[], joints: readonly MobileJoint[]): Set<MobileJoint> {
  const group = bodies.map((b, i) => (b.invMass > 0 ? i : -1))
  const loops = new Set<MobileJoint>()
  for (const j of joints) {
    const [a, b] = [group[j.a], group[j.b]]
    if (a === b) loops.add(j)
    // The ground's group (-1) keeps its name.
    else
      group.forEach(
        (g, i) => g === Math.max(a ?? -1, b ?? -1) && (group[i] = Math.min(a ?? -1, b ?? -1))
      )
  }
  return loops
}

export interface Answer {
  /** [i][k]: how fast joint i moves for a unit push on joint k, both of `asked`. */
  mobility: number[][]
  /** For a unit push on each of `asked`: force and torque (about its centre) on every body. */
  pushes: Float64Array[]
  /** The same for a pull of `mass · gravity` on every body. */
  weight: Float64Array
}

/** `gravity`: the pull per unit of mass, in the units of force the masses go with. */
export function mechanismAnswer(
  bodies: readonly MobileBody[],
  joints: readonly MobileJoint[],
  couplings: readonly MobileCoupling[],
  asked: readonly number[],
  gravity: Vec3 = [0, 0, 0]
): Answer {
  const n = bodies.length
  const coordinate = joints.map((j) => rowOf(n, j, bodies, j.axis, j.type === "revolute"))
  const ties = couplings.map((c) => {
    const [a, b] = [coordinate[c.a], coordinate[c.b]]
    return Float64Array.from(b ?? [], (x, i) => x - c.ratio * (a?.[i] ?? 0))
  })
  const loops = closing(bodies, joints)
  const rows = (js: Iterable<MobileJoint>, least: number) =>
    [...js].flatMap((j) => heldRows(n, j, bodies).map((row) => [row, least] as const))
  const kept = independent(bodies, [
    ...rows(
      joints.filter((j) => !loops.has(j)),
      REDUNDANT
    ),
    ...rows(loops, REDUNDANT_IN_LOOP),
    ...ties.map((row) => [row, REDUNDANT_IN_LOOP] as const),
  ])
  const shared = (push: Row) => {
    const f = Float64Array.from(push)
    for (const k of kept) take(f, k, along(k.y, f) / k.left)
    return f
  }
  const asking = asked.map((i) => coordinate[i] ?? new Float64Array(6 * n))
  const pushes = asking.map(shared)
  const answers = pushes.map((f) => moved(bodies, f))
  const pull = new Float64Array(6 * n)
  bodies.forEach((b, i) => {
    if (b.invMass > 0) for (let k = 0; k < 3; k++) pull[6 * i + k] = (gravity[k] ?? 0) / b.invMass
  })
  return {
    mobility: asking.map((row) => answers.map((y) => along(row, y))),
    pushes,
    weight: shared(pull),
  }
}
