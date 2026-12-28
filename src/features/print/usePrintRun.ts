import type { PartId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { usePrintStore, type PrintRun } from "@/store/session/printStore"

/** The last print check of this part, while it still has the geometry that was checked. */
export function usePrintRun(part: PartId | null): PrintRun | null {
  const run = usePrintStore((s) => (s.run && s.run.part === part ? s.run : null))
  const holds = useDocumentStore(
    (s) => run !== null && s.doc.parts[run.part]?.assetId === run.asset
  )
  return holds ? run : null
}
