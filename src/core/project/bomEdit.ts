import { PartBomSchema, type MakeMethod, type PartBom } from "@/core/schema"

// Editing a part's BOM record as text, one field at a time (PLAN 18.3).

/** Every way a part is made, as shown in the inspector, the dialog and the exports. */
export const MAKE_METHOD_LABELS: Readonly<Record<MakeMethod, string>> = {
  fdm: "3D print (FDM)",
  sla: "3D print (SLA)",
  cnc: "CNC machined",
  laserCut: "Laser cut",
  sheetMetal: "Sheet metal",
  offTheShelf: "Off the shelf",
  other: "Other",
}

export type BomTextField = Exclude<keyof PartBom, "method">

/** A field as its text box shows it; blank when it is not set. */
export function bomText(bom: PartBom | undefined, field: BomTextField): string {
  const value = bom?.[field]
  return value === undefined ? "" : String(value)
}

/** "12.5", "12,50" or "12." (still typing); no thousands separators, which would be a guess. */
function numberOf(text: string): number | null {
  return /^\d+([.,]\d*)?$|^[.,]\d+$/.test(text) ? Number(text.replace(",", ".")) : null
}

const checked = (bom: PartBom): PartBom | null => {
  const parsed = PartBomSchema.safeParse(bom)
  return parsed.success ? parsed.data : null
}

/** The record with `field` read from `text`: blank removes it, null when it is not valid. */
export function withBomText(
  bom: PartBom | undefined,
  field: BomTextField,
  text: string
): PartBom | null {
  const rest: PartBom = { ...bom }
  delete rest[field]
  const trimmed = text.trim()
  if (trimmed === "") return rest
  if (field === "unitCost" || field === "leadTimeDays") {
    const value = numberOf(trimmed)
    return value === null ? null : checked({ ...rest, [field]: value })
  }
  return checked({ ...rest, [field]: field === "currency" ? trimmed.toUpperCase() : trimmed })
}

/** The record with how the part is made, or without it. */
export function withBomMethod(bom: PartBom | undefined, method: MakeMethod | undefined): PartBom {
  const rest: PartBom = { ...bom }
  delete rest.method
  return method ? { ...rest, method } : rest
}
