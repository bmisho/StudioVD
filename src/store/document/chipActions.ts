import type { Draft } from "immer"
import {
  BlockDefSchema,
  newId,
  SCHEMATIC_CAPS,
  type BlockDef,
  type BlockDefId,
  type NodeId,
  type SceneDocument,
} from "@/core/schema"
import type { ChipDraft } from "@/core/sim/chip/draft"
import { without } from "@/core/sim/chip/without"
import type { Get, Set } from "./actionTypes"
import { fits, nextLabel, type Position } from "./schematicActions"
import { keepFittingWires } from "./schematicRepair"

export interface ChipActions {
  /** A new chip (PLAN 17.8) as a block at `position`, one undo entry; why not, if refused. */
  createChip: (draft: ChipDraft, position: Position) => { node: NodeId } | { refused: string }
  /** Changes a chip for every block of it; wires follow renamed pins. Why not, if refused. */
  updateChip: (id: BlockDefId, draft: ChipDraft) => string | null
}

const defOf = (id: BlockDefId, draft: ChipDraft) => {
  const parsed = BlockDefSchema.safeParse({ id, ...without(draft, "was") })
  return parsed.success ? parsed.data : (parsed.error.issues[0]?.message ?? "Not a valid chip")
}

/** Wires and bindings at renamed pins name the pin's new key. */
function followPins(
  doc: Draft<SceneDocument>,
  id: BlockDefId,
  old: BlockDef,
  was: ChipDraft["was"]
) {
  const now = new Map(Object.entries(was).map(([key, before]) => [before, key]))
  const moved = (node: NodeId, key: string) =>
    doc.schematic.nodes[node]?.blockDefId === id && old.ports.some((p) => p.key === key)
      ? (now.get(key) ?? key)
      : key
  for (const e of Object.values(doc.schematic.edges)) {
    e.sourcePort = moved(e.source, e.sourcePort)
    e.targetPort = moved(e.target, e.targetPort)
  }
  for (const b of Object.values(doc.bindings)) {
    if (b.from.kind === "output" || b.from.kind === "light")
      b.from.port = moved(b.from.node, b.from.port)
    if (b.to.kind === "input") b.to.port = moved(b.to.node, b.to.port)
  }
}

export function chipActions(set: Set, get: Get): ChipActions {
  return {
    createChip: (draft, position) => {
      const { schematic } = get().doc
      if (!fits(position)) return { refused: "That place is outside the schematic" }
      if (
        Object.keys(schematic.blockDefs).length >= SCHEMATIC_CAPS.blockDefs ||
        Object.keys(schematic.nodes).length >= SCHEMATIC_CAPS.nodes
      )
        return { refused: "The schematic is full" }
      const def = defOf(newId<BlockDefId>(), draft)
      if (typeof def === "string") return { refused: def }
      const id = newId<NodeId>()
      const label = nextLabel(get().doc, def.name).slice(0, 64)
      set((s) => {
        s.doc.schematic.blockDefs[def.id] = def
        s.doc.schematic.nodes[id] = {
          id,
          blockDefId: def.id,
          position: { x: position.x + 0, y: position.y + 0 },
          label,
          paramValues: {},
        }
      })
      return { node: id }
    },
    updateChip: (id, draft) => {
      const { blockDefs } = get().doc.schematic
      const old = Object.hasOwn(blockDefs, id) ? blockDefs[id] : undefined
      if (!old?.chip) return "That chip is gone"
      const def = defOf(id, draft)
      if (typeof def === "string") return def
      set((s) => {
        followPins(s.doc, id, old, draft.was)
        s.doc.schematic.blockDefs[id] = def
        keepFittingWires(s.doc, id)
      })
      return null
    },
  }
}
