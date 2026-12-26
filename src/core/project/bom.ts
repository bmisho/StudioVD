import { partMass } from "@/core/physics/partMass"
import type { MakeMethod, Part, PartBom, PartId, SceneDocument } from "@/core/schema"

/** One line of the bill of materials: identical parts, counted (PLAN 18.4). */
export interface BomRow {
  name: string
  quantity: number
  partIds: PartId[]
  material: string
  massEachKg: number
  massKg: number
  bom: PartBom
  /** quantity × unit cost, or null when no cost is set. */
  cost: number | null
}

export interface BomTotals {
  partCount: number
  massKg: number
  /** One sum per currency, never converted or added together; "" is a cost without one. */
  costs: { currency: string; amount: number }[]
  /** Lines whose cost is unknown, so the sums above leave them out. */
  uncostedRows: number
  /** The longest lead time and the line behind it. */
  longestLead: { days: number; name: string } | null
  methods: { method: MakeMethod; quantity: number }[]
}

type BomSource = Pick<SceneDocument, "parts" | "assets" | "materials">

const NO_MATERIAL = "None (steel density)"

/** What makes two parts the same line; field order in a record does not matter. */
function lineKey(part: Part): string {
  const b = part.bom ?? {}
  const slots = (part.materialSlots ?? []).map((s) => [s.slot, s.materialId]).sort()
  return JSON.stringify([
    part.name,
    part.assetId,
    part.materialId,
    slots,
    part.massOverrideKg ?? null,
    Object.entries(b).sort(([x], [y]) => (x < y ? -1 : 1)),
  ])
}

/**
 * The bill of materials of the whole project, hidden parts included (hiding is a view matter):
 * parts with the same name, geometry, materials, mass override and BOM record share a line.
 */
export function billOfMaterials(doc: BomSource): { rows: BomRow[]; totals: BomTotals } {
  const byKey = new Map<string, BomRow>()
  for (const part of Object.values(doc.parts)) {
    const key = lineKey(part)
    let row = byKey.get(key)
    if (!row) {
      const material =
        part.materialId !== null && Object.hasOwn(doc.materials, part.materialId)
          ? doc.materials[part.materialId]?.name
          : undefined
      row = {
        name: part.name,
        quantity: 0,
        partIds: [],
        material: material ?? NO_MATERIAL,
        massEachKg: partMass(doc, part).massKg,
        massKg: 0,
        bom: part.bom ?? {},
        cost: null,
      }
      byKey.set(key, row)
    }
    row.quantity++
    row.partIds.push(part.id)
    row.massKg = row.quantity * row.massEachKg
    row.cost = row.bom.unitCost === undefined ? null : row.quantity * row.bom.unitCost
  }
  const rows = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name))
  return { rows, totals: totalsOf(rows) }
}

function totalsOf(rows: readonly BomRow[]): BomTotals {
  const costs = new Map<string, number>()
  const methods = new Map<MakeMethod, number>()
  let longestLead: BomTotals["longestLead"] = null
  for (const { bom, cost, quantity, name } of rows) {
    if (cost !== null) costs.set(bom.currency ?? "", (costs.get(bom.currency ?? "") ?? 0) + cost)
    if (bom.method) methods.set(bom.method, (methods.get(bom.method) ?? 0) + quantity)
    const days = bom.leadTimeDays
    if (days !== undefined && days > (longestLead?.days ?? -1)) longestLead = { days, name }
  }
  return {
    partCount: rows.reduce((n, r) => n + r.quantity, 0),
    massKg: rows.reduce((m, r) => m + r.massKg, 0),
    costs: [...costs]
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    uncostedRows: rows.filter((r) => r.cost === null).length,
    longestLead,
    methods: [...methods].map(([method, quantity]) => ({ method, quantity })),
  }
}
