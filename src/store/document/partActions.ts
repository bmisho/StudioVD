import type { Draft } from "immer"
import { nestsTooDeep } from "@/core/scene/groupNesting"
import { commonParent, topLevelItems } from "@/core/scene/partOps"
import type { SelectionRef } from "@/core/scene/selection"
import { deepEqual } from "@/core/util/deepEqual"
import {
  type ColliderKind,
  type AnchorId,
  type ConnectorId,
  type EdgeId,
  NameSchema,
  newId,
  PoseSchema,
  type GroupId,
  type MateId,
  type NodeId,
  type PartBom,
  PartBomSchema,
  type PartId,
  type Pose,
  type SceneDocument,
} from "@/core/schema"
import { removeAnchors, removeGroups, removeMates, removeParts, removeSchematic } from "./deletion"

export interface PartActions {
  /** Renames a part; names the schema would reject are ignored (like `renameGroup`). */
  renamePart: (id: PartId, name: string) => void
  setPartsVisible: (ids: readonly PartId[], visible: boolean) => void
  /** Grounded parts are fixed in test mode (PLAN 4.7); in design mode they still move. */
  setPartsGrounded: (ids: readonly PartId[], grounded: boolean) => void
  /** How the parts collide in test mode (PLAN 10.2). */
  setPartsCollider: (ids: readonly PartId[], collider: ColliderKind) => void
  /** A part's BOM record (PLAN 18.3); an empty one removes it, an invalid one is ignored. */
  setPartBom: (id: PartId, bom: PartBom | undefined) => void
  /** Deletes parts with their anchors, mates, couplings, bindings and unused assets. */
  deleteParts: (ids: readonly PartId[]) => void
  /**
   * Deletes parts, groups and anchors together: ONE undo entry (Edit › Delete on a mixed
   * selection). Anchors go with the mates on them.
   */
  deleteItems: (
    parts: readonly PartId[],
    groups: readonly GroupId[],
    anchors?: readonly AnchorId[],
    mates?: readonly MateId[],
    connectors?: readonly ConnectorId[],
    schematic?: { nodes: readonly NodeId[]; edges: readonly EdgeId[] }
  ) => void
  /**
   * Moves the selected parts and groups (outermost ones) into a new group under their shared
   * parent. With nothing to move, creates an empty group at the root. Returns its id, or
   * null (and changes nothing) when groups would nest deeper than a file may hold.
   */
  groupItems: (items: readonly SelectionRef[], name: string) => GroupId | null
  /** Design pose from the transform gizmo; an invalid pose is ignored. */
  setPartPose: (id: PartId, pose: Pose) => void
  /** Several parts' poses at once, one undo entry (test mode's Apply pose, PLAN 10.7). */
  setPartPoses: (poses: ReadonlyMap<PartId, Pose>) => void
}

type Set = (fn: (state: Draft<{ doc: SceneDocument }>) => void) => void

export function partActions(set: Set): PartActions {
  const each = (ids: readonly PartId[], fn: (part: SceneDocument["parts"][PartId]) => void) =>
    set((s) => {
      for (const id of ids) {
        const part = Object.hasOwn(s.doc.parts, id) ? s.doc.parts[id] : undefined
        if (part) fn(part)
      }
    })

  return {
    renamePart: (id, name) => {
      const parsed = NameSchema.safeParse(name)
      if (!parsed.success) return
      each([id], (part) => {
        if (part.name !== parsed.data) part.name = parsed.data
      })
    },

    setPartsVisible: (ids, visible) =>
      each(ids, (part) => {
        if (part.visible !== visible) part.visible = visible
      }),

    setPartsGrounded: (ids, grounded) =>
      each(ids, (part) => {
        if (part.grounded !== grounded) part.grounded = grounded
      }),

    setPartsCollider: (ids, collider) =>
      each(ids, (part) => {
        if (part.collider !== collider) part.collider = collider
      }),

    setPartBom: (id, bom) => {
      const parsed = PartBomSchema.safeParse(bom ?? {})
      if (!parsed.success) return
      // `{ vendor: undefined }` is a field left out, not one stored.
      const kept = Object.entries(parsed.data).filter(([, v]) => v !== undefined)
      const next = kept.length > 0 ? (Object.fromEntries(kept) as PartBom) : undefined
      each([id], (part) => {
        if (deepEqual(part.bom, next)) return
        if (next) part.bom = next
        else delete part.bom
      })
    },

    deleteParts: (ids) => set((s) => removeParts(s.doc, ids)),

    deleteItems: (parts, groups, anchors = [], mates = [], connectors = [], schematic) =>
      set((s) => {
        if (schematic) removeSchematic(s.doc, schematic.nodes, schematic.edges)
        // A component's group goes with the whole component (its parts, anchors, mates).
        const whole = groups.flatMap((g) =>
          Object.values(s.doc.components)
            .filter((c) => c.groupId === g)
            .flatMap((c) => Object.values(c.parts))
        )
        removeParts(s.doc, [...parts, ...whole])
        removeGroups(s.doc, groups)
        removeAnchors(s.doc, anchors)
        removeMates(s.doc, mates)
        for (const id of connectors) delete s.doc.connectors[id]
      }),

    groupItems: (items, name) => {
      const valid = NameSchema.parse(name) // a programming error, not user input
      const id = newId<GroupId>()
      let grouped = false
      set((s) => {
        const moving = topLevelItems(s.doc, items)
        const parentId = commonParent(s.doc, moving)
        const moves: Record<string, string | null> = { [id]: parentId }
        for (const item of moving) if (item.kind === "group") moves[item.id] = id
        if (nestsTooDeep(s.doc.groups, moves)) return
        grouped = true
        s.doc.groups[id] = { id, name: valid, parentId }
        for (const item of moving) {
          if (item.kind === "part") {
            const part = s.doc.parts[item.id as PartId]
            if (part) part.parentId = id
          } else {
            const group = s.doc.groups[item.id as GroupId]
            if (group) group.parentId = id
          }
        }
      })
      return grouped ? id : null
    },

    setPartPose: (id, pose) => {
      if (!PoseSchema.safeParse(pose).success) return
      each([id], (part) => {
        part.pose = { positionMm: [...pose.positionMm], quaternion: [...pose.quaternion] }
      })
    },

    setPartPoses: (poses) => {
      // All or nothing: one pose the schema refuses (out of range) leaves every part put.
      if ([...poses.values()].some((p) => !PoseSchema.safeParse(p).success)) return
      each([...poses.keys()], (part) => {
        const pose = poses.get(part.id)
        if (pose) part.pose = { positionMm: [...pose.positionMm], quaternion: [...pose.quaternion] }
      })
    },
  }
}
