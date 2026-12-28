import { applyPoint, compose, IDENTITY_RIGID, invert, type Rigid } from "@/core/math/rigid"
import { cross, dot, quatFromAxisAngle, rotate, scale, sub } from "@/core/math/vec3"
import type { MateId, PartId, Vec3 } from "@/core/schema"
import type { PhysicsJointModel, PhysicsModel } from "./modelTypes"

// A mechanism as a tree of joints and the joints that close its loops (PLAN 21.1). Every tree
// joint has coordinates measured from the design pose; the closing joints are equations on them.

/** The ground, however many bodies stand on it. */
export const GROUND = "ground"

/** A tree joint, from the side that is nearer the root to the one it carries. */
export interface TreeLink {
  joint: PhysicsJointModel
  parent: string
  child: string
  /** 1 when the child is the mate's B side, whose coordinate counts up. */
  sign: 1 | -1
}

export interface Linkage {
  /** Parents before children. */
  links: TreeLink[]
  /** Joints that close a loop over the tree. */
  closing: PhysicsJointModel[]
  /** The node a body is: itself, or the ground. */
  node: (body: PartId) => string
}

/** How many coordinates a joint has: a ball joint turns three ways. */
export const freedomOf = (j: PhysicsJointModel): number => (j.type === "spherical" ? 3 : 1)

/**
 * The tree, taking joints in the order of `first` and then as they come, so that those named
 * first are tree joints (with a coordinate of their own) unless they close a loop themselves. `root` is
 * where a mechanism that floats stands.
 */
export function linkageOf(model: PhysicsModel, first: readonly MateId[], root: PartId): Linkage {
  const grounded = new Set(model.bodies.filter((b) => b.grounded).map((b) => b.id))
  const node = (id: PartId): string => (grounded.has(id) ? GROUND : id)
  const joints = model.joints.filter((j) => node(j.bodyA) !== node(j.bodyB))
  const rank = new Map(first.map((id, i) => [id, i]))
  const order = [...joints].sort(
    (a, b) => (rank.get(a.mateId) ?? first.length) - (rank.get(b.mateId) ?? first.length)
  )
  // Kruskal: a joint whose ends are joined already closes a loop.
  const parentOf = new Map<string, string>()
  const top = (n: string): string => {
    let at = n
    for (let up = parentOf.get(at); up !== undefined; up = parentOf.get(at)) at = up
    return at
  }
  const edges = new Map<string, PhysicsJointModel[]>()
  const closing: PhysicsJointModel[] = []
  for (const j of order) {
    const [a, b] = [node(j.bodyA), node(j.bodyB)]
    if (top(a) === top(b)) {
      closing.push(j)
      continue
    }
    parentOf.set(top(a), top(b))
    for (const n of [a, b]) edges.set(n, [...(edges.get(n) ?? []), j])
  }
  const links: TreeLink[] = []
  const seen = new Set<string>()
  const grow = (from: string) => {
    if (seen.has(from)) return
    seen.add(from)
    const queue = [from]
    for (const parent of queue)
      for (const joint of edges.get(parent) ?? []) {
        const isB = node(joint.bodyA) === parent
        const child = node(isB ? joint.bodyB : joint.bodyA)
        if (seen.has(child)) continue
        seen.add(child)
        queue.push(child)
        links.push({ joint, parent, child, sign: isB ? 1 : -1 })
      }
  }
  grow(GROUND)
  grow(node(root))
  for (const b of model.bodies) grow(node(b.id))
  return { links, closing, node }
}

/** The motion of a joint's child by its coordinates `x` (rad or mm), its parent still. */
export function linkMotion({ joint: j, sign }: TreeLink, x: readonly number[]): Rigid {
  if (j.type === "prismatic") return { q: IDENTITY_RIGID.q, t: scale(j.axis, sign * (x[0] ?? 0)) }
  const turn: Vec3 = [x[0] ?? 0, x[1] ?? 0, x[2] ?? 0]
  const angle = j.type === "spherical" ? Math.hypot(...turn) : sign * (x[0] ?? 0)
  const axis = j.type !== "spherical" ? j.axis : angle > 0 ? scale(turn, 1 / angle) : j.axis
  const q = quatFromAxisAngle(axis, angle)
  return { q, t: sub(j.pointMm, rotate(q, j.pointMm)) } // about the joint's own point
}

/** What is left open at a closing joint, 0 when it holds: lengths in mm, turns times `size`. */
export function gapAt(j: PhysicsJointModel, a: Rigid, b: Rigid, size: number): number[] {
  const apart = sub(applyPoint(b, j.pointMm), applyPoint(a, j.pointMm))
  if (j.type === "spherical") return [...apart]
  const axis = rotate(a.q, j.axis)
  if (j.type === "revolute") return [...apart, ...scale(sub(rotate(b.q, j.axis), axis), size)]
  const across = sub(apart, scale(axis, dot(apart, axis)))
  const turned = [0, 1, 2].map((k): Vec3 => {
    const e: Vec3 = [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]
    return scale(sub(rotate(b.q, e), rotate(a.q, e)), size)
  })
  return [...across, ...turned.flat()]
}

/** A closing joint's coordinate, measured between its two bodies as they stand. */
export function measured(j: PhysicsJointModel, a: Rigid, b: Rigid): number {
  const rel = compose(invert(a), b)
  if (j.type === "prismatic") return j.zero + dot(rel.t, j.axis)
  const side = Math.abs(j.axis[0]) < 0.9 ? ([1, 0, 0] as Vec3) : ([0, 1, 0] as Vec3)
  const u = cross(j.axis, side)
  const v = rotate(rel.q, u)
  return j.zero + Math.atan2(dot(cross(u, v), j.axis), dot(u, v))
}
