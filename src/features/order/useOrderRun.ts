import { useDocumentStore } from "@/store/document/documentStore"
import { useOrderStore, type OrderRun } from "@/store/session/orderStore"
import { sameParts } from "./orderService"

/** The last order worked out, while the assembly is still the one it was worked out from. */
export function useOrderRun(): OrderRun | null {
  const run = useOrderStore((s) => s.run)
  const holds = useDocumentStore((s) => run !== null && sameParts(s.doc, run.doc))
  return holds ? run : null
}
