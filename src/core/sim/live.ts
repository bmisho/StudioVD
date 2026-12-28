import type { MateId, NodeId, SceneDocument } from "@/core/schema"
import type { SimResult } from "./engine/results"
import { simulate } from "./engine/simulate"
import type { Injected, JointMotion, Machines } from "./engine/types"

// Power on (Phase 24): the circuit stepped along with the 3D parts, one solve for each physics
// step. A "Hinge in 3D" or "Slide in 3D" block stands for the mate whose position is bound to it.

const JOINT_MODELS: Readonly<Record<string, "revolute" | "prismatic">> = {
  "mechanical.joint@1": "revolute",
  "mechanical.slide@1": "prismatic",
}

type Doc = Pick<SceneDocument, "schematic" | "bindings" | "mates">

/** The kind of joint a block stands for, or null when it is another block. */
export function jointKindOf(doc: Pick<Doc, "schematic">, node: NodeId) {
  const { nodes, blockDefs } = doc.schematic
  const block = Object.hasOwn(nodes, node) ? nodes[node] : undefined
  const model = block && blockDefs[block.blockDefId]?.simModel
  return model && Object.hasOwn(JOINT_MODELS, model) ? (JOINT_MODELS[model] ?? null) : null
}

/** The mate each joint block drives. A mate has one driver: of two blocks, the first. */
export function drivenJoints(doc: Doc): Record<string, MateId> {
  const out: Record<string, MateId> = {}
  for (const { from, to } of Object.values(doc.bindings)) {
    if (from.kind !== "mateCoordinate" || to.kind !== "input" || to.port !== "position") continue
    const kind = jointKindOf(doc, to.node)
    if (!kind || doc.mates[from.mate]?.type !== kind) continue
    if (!Object.values(out).includes(from.mate)) out[to.node] = from.mate
  }
  return out
}

export const hasDrivenJoint = (doc: Doc): boolean => Object.keys(drivenJoints(doc)).length > 0

/** Bindings that bring gravity on a driven joint into the circuit: the parts now have it. */
export function withoutDoubleGravity<D extends Doc>(doc: D): D {
  const driven = new Set(Object.values(drivenJoints(doc)))
  const bindings = Object.fromEntries(
    Object.entries(doc.bindings).filter(
      ([, b]) => !(b.from.kind === "gravityLoad" && driven.has(b.from.mate))
    )
  ) as Doc["bindings"]
  return { ...doc, bindings }
}

export interface LiveCircuit {
  /** Solves one step; gives what each joint block puts on its joint (N·m or N). */
  step: (
    joints: Readonly<Record<string, JointMotion>>,
    dt: number,
    injected: Injected
  ) => Record<string, number>
  /** The operating point of the last step. */
  last: () => SimResult | null
}

/**
 * The circuit from its starting state, carrying its memories from step to step. `docOf` is asked
 * at every step, so an edit made while it runs takes effect at once.
 */
export function liveCircuit(docOf: () => Parameters<typeof simulate>[0]): LiveCircuit {
  let state: SimResult["state"] | undefined
  let result: SimResult | null = null
  let steps = 0
  const machines: Machines = new Map()
  return {
    step: (joints, dt, injected) => {
      const clock = { time: steps++ * dt, dt }
      const now = { ...injected, joints: { ...joints } }
      result = simulate(docOf(), { state, injected: now, clock, machines })
      // A step that did not solve puts nothing on the joints, rather than a wild number.
      if (!result.converged) return {}
      state = result.state
      const ports = result.ports
      return Object.fromEntries(
        Object.keys(joints).map((node) => [node, ports[`${node}/axis`]?.flow ?? 0])
      )
    },
    last: () => result,
  }
}
