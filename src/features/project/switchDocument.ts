import type { SceneDocument } from "@/core/schema"
import { cancelTimeRun } from "@/features/simulation/timeRunService"
import { useChipMakerStore } from "@/store/session/chipMakerStore"
import type { ProjectDeps } from "./projectDeps"

/**
 * Replaces the open document (New, Open, Restore). History is cleared after the swap (the
 * order `history.clear` expects), session state that pointed into the old document goes,
 * and so does geometry nothing in the new one uses. `saved`: the file holds exactly `doc`.
 */
export function switchDocument(deps: ProjectDeps, doc: SceneDocument, saved: boolean): void {
  deps.tracker.expect(saved ? doc : null)
  deps.document.getState().replaceDocument(doc)
  deps.history.clear()
  deps.session.getState().resetForDocument()
  useChipMakerStore.getState().close()
  cancelTimeRun() // a time run belongs to the document it ran
  deps.retainAssets(new Set([...Object.keys(doc.assets), ...Object.keys(doc.textures)]))
  deps.fitAll()
}
