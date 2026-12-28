import { APP_VERSION } from "@/core/app-info"
import { createEmptyDocument } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { DEFAULT_PREFERENCES, usePreferencesStore } from "@/store/preferences/preferencesStore"
import { endAnchorTarget } from "@/store/session/anchorTargetStore"
import { clearHeat } from "@/store/session/heatStore"
import { clearMotion } from "@/store/session/motionStore"
import { clearOrder } from "@/store/session/orderStore"
import { clearPrint } from "@/store/session/printStore"
import { useChipMakerStore } from "@/store/session/chipMakerStore"
import { useMassViewStore } from "@/store/session/massViewStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import { initialSessionState, useSessionStore } from "@/store/session/sessionStore"

/** Resets the app-wide singleton stores between component tests. */
export function resetStores(): void {
  useDocumentStore.setState({ doc: createEmptyDocument(APP_VERSION) })
  useDocumentStore.temporal.getState().clear()
  useSessionStore.setState({ ...initialSessionState })
  usePreferencesStore.setState({ ...DEFAULT_PREFERENCES })
  endAnchorTarget()
  clearHeat()
  clearMotion()
  clearPrint()
  clearOrder()
  useTimeRunStore.getState().close()
  useChipMakerStore.getState().close()
  useMassViewStore.setState({ showCog: false })
}
