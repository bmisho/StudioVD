import { useDocumentStore } from "@/store/document/documentStore"
import { heatScale, useHeatStore, type HeatRun } from "@/store/session/heatStore"

/** The last heat check, while the project is still the one it was worked out from. */
export function useHeatRun(): HeatRun | null {
  const run = useHeatStore((s) => s.run)
  const holds = useDocumentStore((s) => run !== null && s.doc === run.doc)
  return holds ? run : null
}

/** Where a part is on the scale from cool to hot, 0 to 1, while the 3D view shows it. */
export function useHeatTint(partId: string): number | undefined {
  const run = useHeatRun()
  const view = useHeatStore((s) => s.view)
  const t = run && view ? run.parts[view][partId] : undefined
  if (!run || t === undefined) return undefined
  const [low, high] = heatScale(run)
  return Math.min(1, Math.max(0, (t - low) / (high - low)))
}
