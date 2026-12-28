import { temporal } from "zundo"
import { create } from "zustand"
import { immer } from "zustand/middleware/immer"
import { APP_VERSION } from "@/core/app-info"
import { entityBatchProblems, type EntityBatch } from "@/core/scene/entityBatch"
import { nestsTooDeep } from "@/core/scene/groupNesting"
import {
  createEmptyDocument,
  NameSchema,
  newId,
  type GroupId,
  type SceneDocument,
} from "@/core/schema"
import { removeGroups } from "./deletion"
import { anchorActions, type AnchorActions } from "./anchorActions"
import { componentActions, type ComponentActions } from "./componentActions"
import { cableActions, type CableActions } from "./cableActions"
import { connectorActions, type ConnectorActions } from "./connectorActions"
import { couplingActions, type CouplingActions } from "./couplingActions"
import { simulationActions, type SimulationActions } from "./simulationActions"
import { applyEntityBatch } from "./applyBatch"
import { bindingActions, type BindingActions } from "./bindingActions"
import { slotActions, type SlotActions } from "./slotActions"
import { schematicActions, type SchematicActions } from "./schematicActions"
import { chipActions, type ChipActions } from "./chipActions"
import { firmwareActions, type FirmwareActions } from "./firmwareActions"
import { blockDefActions, type BlockDefActions } from "./blockDefActions"
import { mateActions, type MateActions } from "./mateActions"
import { materialActions, type MaterialActions } from "./materialActions"
import { partActions, type PartActions } from "./partActions"

/** Maximum undo depth. Snapshots share structure (immer), so each costs only what changed. */
export const HISTORY_LIMIT = 200

export interface DocumentState
  extends
    PartActions,
    MaterialActions,
    AnchorActions,
    MateActions,
    ComponentActions,
    ConnectorActions,
    CableActions,
    CouplingActions,
    SimulationActions,
    BindingActions,
    SlotActions,
    SchematicActions,
    BlockDefActions,
    FirmwareActions,
    ChipActions {
  /** The persisted, undoable document (CLAUDE.md §4, kind 1). */
  doc: SceneDocument
  /** Replaces the whole document (open, new). The caller decides whether to clear history. */
  replaceDocument: (doc: SceneDocument) => void
  /**
   * Creates a group. An unknown parent (e.g. undone meanwhile) falls back to the root; one
   * already at the deepest nesting a file may hold throws (callers pass known parents).
   */
  createGroup: (name: string, parentId?: GroupId | null) => GroupId
  /** Renames a group; names the schema would reject (empty, too long) are ignored. */
  renameGroup: (id: GroupId, name: string) => void
  /** Deletes groups; their children move up to the deleted group's parent. */
  deleteGroups: (ids: readonly GroupId[]) => void
  /**
   * Inserts assets, groups, parts, anchors and mates as ONE undo entry. Throws on an invalid batch
   * (duplicate id, dangling reference): callers build batches, users never type them.
   */
  insertEntities: (batch: EntityBatch) => void
}

/** Only `doc` is recorded in history; actions are functions and never change. */
type HistoryState = Pick<DocumentState, "doc">

export function createDocumentStore(initial?: SceneDocument) {
  return create<DocumentState>()(
    temporal(
      immer((set, get) => ({
        doc: initial ?? createEmptyDocument(APP_VERSION),

        replaceDocument: (doc) => set({ doc }),

        createGroup: (name, parentId = null) => {
          // Store actions must never produce a document the schema rejects (scene.json is the
          // contract). A bad name here is a programming error, not user input.
          const valid = NameSchema.parse(name)
          const id = newId<GroupId>()
          set((s) => {
            const parent =
              parentId !== null && Object.hasOwn(s.doc.groups, parentId) ? parentId : null
            if (nestsTooDeep(s.doc.groups, { [id]: parent }))
              throw new Error("Groups cannot be nested any deeper.")
            s.doc.groups[id] = { id, name: valid, parentId: parent }
          })
          return id
        },

        renameGroup: (id, name) => {
          const parsed = NameSchema.safeParse(name)
          if (!parsed.success) return
          set((s) => {
            const group = Object.hasOwn(s.doc.groups, id) ? s.doc.groups[id] : undefined
            if (group && group.name !== parsed.data) group.name = parsed.data
          })
        },

        deleteGroups: (ids) => set((s) => removeGroups(s.doc, ids)),

        ...partActions(set),
        ...materialActions(set, get),
        ...anchorActions(set, get),
        ...mateActions(set, get),
        ...componentActions(set, get),
        ...connectorActions(set, get),
        ...cableActions(set, get),
        ...couplingActions(set, get),
        ...simulationActions(set),
        ...bindingActions(set, get),
        ...slotActions(set, get),
        ...schematicActions(set, get),
        ...blockDefActions(set, get),
        ...firmwareActions(set, get),
        ...chipActions(set, get),

        insertEntities: (batch) => {
          const problems = entityBatchProblems(get().doc, batch)
          if (problems.length > 0) throw new Error(`Invalid entity batch: ${problems.join("; ")}`)
          set((s) => applyEntityBatch(s.doc, batch))
        },
      })),
      {
        partialize: (state): HistoryState => ({ doc: state.doc }),
        // immer keeps `doc` referentially equal when an action changes nothing, so no-op
        // actions (renaming to the same name, deleting a missing id) add no undo entry.
        equality: (past, current) => past.doc === current.doc,
        limit: HISTORY_LIMIT,
      }
    )
  )
}

export type DocumentStore = ReturnType<typeof createDocumentStore>

/** The app-wide document store. Tests create their own with `createDocumentStore()`. */
export const useDocumentStore = createDocumentStore()
