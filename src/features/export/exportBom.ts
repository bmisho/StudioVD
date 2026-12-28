import { cutList } from "@/core/connectors/cutList"
import { massSummary } from "@/core/physics/massSummary"
import { billOfMaterials } from "@/core/project/bom"
import { bomCsv, bomMarkdown } from "@/core/project/bomExport"
import type { SceneDocument } from "@/core/schema"
import type { PowerBudget } from "@/core/sim/analysis/powerBudget"
import { askBudget } from "@/features/simulation/analysisService"
import { assetInertia } from "@/features/viewport/parts/assetInertia"
import { pickExportPath, writeExport } from "@/lib/tauri/files"
import { err, ok, type Result } from "@/lib/tauri/result"
import { useDocumentStore } from "@/store/document/documentStore"

export type BomFormat = "csv" | "md"

/** The local calendar date as YYYY-MM-DD. */
const isoDate = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-")

/** The bill of materials as a file's text; the report adds mass, power and the cables. */
export function bomFileText(
  doc: SceneDocument,
  format: BomFormat,
  now: Date,
  power: PowerBudget | null = null
): string {
  const { rows, totals } = billOfMaterials(doc)
  if (format === "csv") return bomCsv(rows)
  const visible = Object.values(doc.parts).filter((p) => p.visible)
  const mass = massSummary(
    doc,
    visible.map((p) => p.id),
    assetInertia
  )
  const project = doc.project.name.trim() || "Project"
  return bomMarkdown({
    project,
    date: isoDate(now),
    rows,
    totals,
    mass,
    cables: cutList(doc),
    power,
  })
}

/** File › Export › Bill of Materials (PLAN 18.5). */
export async function exportBom(format: BomFormat): Promise<Result<void>> {
  const { doc } = useDocumentStore.getState()
  if (Object.keys(doc.parts).length === 0)
    return err({ kind: "invalidInput", message: "The project has no parts to list." })
  const stem = doc.project.name.trim() || "project"
  const target = await pickExportPath(format, `${stem} bill of materials`)
  if (!target.ok) return target
  if (target.value === null) return ok(undefined) // cancelled
  const wired = format === "md" && Object.keys(doc.schematic.nodes).length > 0
  const budget = wired ? await askBudget().answer : null
  const power = budget?.ok ? budget.value : null
  const text = bomFileText(doc, format, new Date(), power)
  return writeExport(target.value.token, new TextEncoder().encode(text))
}
