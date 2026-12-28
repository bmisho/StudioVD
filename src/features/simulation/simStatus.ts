import type { SimResult } from "@/core/sim/engine/results"
import type { SimStatus } from "@/store/session/sessionStore"

/** What the status bar says of a solve: its worst finding. */
export function statusOf(result: SimResult): SimStatus {
  if (result.diagnostics.some((d) => d.severity === "error")) return "error"
  return result.diagnostics.some((d) => d.severity === "warning") ? "warning" : "solved"
}
