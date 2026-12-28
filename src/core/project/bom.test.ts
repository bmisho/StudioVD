import { describe, expect, it } from "vitest"
import { cutList } from "@/core/connectors/cutList"
import { massSummary } from "@/core/physics/massSummary"
import { createTestRig } from "@/core/scene/testRig"
import { createEmptyDocument, newId, type PartBom, type PartId } from "@/core/schema"
import { csvCell } from "@/core/util/csv"
import { billOfMaterials } from "./bom"
import { bomCsv, bomMarkdown, mdCell } from "./bomExport"

/** One Base and `leaves.length` Leaves, each leaf with its own BOM record. */
function doc(baseBom?: PartBom, leaves: (PartBom | undefined)[] = [undefined]) {
  const d = createEmptyDocument("0.1.0")
  const rig = createTestRig()
  const [base, leaf] = rig.parts
  if (!base || !leaf) throw new Error("rig incomplete")
  for (const a of rig.assets) d.assets[a.id] = a
  d.parts[base.id] = { ...base, ...(baseBom && { bom: baseBom }) }
  for (const bom of leaves) {
    const id = newId<PartId>()
    d.parts[id] = { ...leaf, id, ...(bom && { bom }) }
  }
  return d
}
const LEAF_KG = 7850e-9 * 60 * 8 * 60

describe("billOfMaterials (PLAN 18.4)", () => {
  it("counts identical parts on one line, whatever order their records were written in", () => {
    const { rows, totals } = billOfMaterials(
      doc(undefined, [
        { vendor: "Acme", unitCost: 2 },
        { unitCost: 2, vendor: "Acme" },
        { vendor: "Other", unitCost: 2 },
      ])
    )
    expect(rows.map((r) => r.quantity).sort()).toEqual([1, 1, 2])
    const pair = rows.find((r) => r.quantity === 2)
    expect(pair?.massKg).toBeCloseTo(2 * LEAF_KG, 12)
    expect(pair?.cost).toBe(4)
    expect(totals.partCount).toBe(4)
  })

  it("keeps currencies apart, counts lines without a cost, finds the longest lead", () => {
    const { totals } = billOfMaterials(
      doc(undefined, [
        { unitCost: 2, currency: "EUR", leadTimeDays: 3, method: "fdm" },
        { unitCost: 5, currency: "USD", leadTimeDays: 21, method: "cnc" },
        { unitCost: 1 },
      ])
    )
    expect(totals.costs).toEqual([
      { currency: "", amount: 1 },
      { currency: "EUR", amount: 2 },
      { currency: "USD", amount: 5 },
    ])
    expect(totals.uncostedRows).toBe(1)
    expect(totals.longestLead).toEqual({ days: 21, name: "Leaf" })
  })

  it("a part whose material is missing still has a line", () => {
    expect(billOfMaterials(doc()).rows.map((r) => r.material)).toContain("None (steel density)")
  })
})

describe("BOM exports (PLAN 18.5)", () => {
  it("CSV quotes cells and disarms formulas; numbers stay numbers", () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"')
    expect(csvCell("=1+1")).toBe("'=1+1")
    expect(csvCell(-3)).toBe("-3")
    const csv = bomCsv(billOfMaterials(doc({ vendor: "=HYPERLINK(1)", unitCost: 0.1 })).rows)
    expect(csv.split("\r\n")).toHaveLength(4) // header, two lines, the end
    expect(csv).toContain("'=HYPERLINK(1)")
  })

  it("Markdown holds the totals, the parts, the mass properties and no user markup", () => {
    const d = doc({ unitCost: 12.5, currency: "EUR", note: "a | <b>" })
    const mass = massSummary(
      d,
      Object.values(d.parts).map((p) => p.id),
      () => null
    )
    const report = { project: "Rig", date: "2026-12-26", ...billOfMaterials(d), mass }
    const md = bomMarkdown({ ...report, cables: cutList(d) })
    expect(md).toContain("# Rig: bill of materials")
    expect(md).toContain("- Cost: 12.50 EUR (1 line without a cost)")
    expect(md).toContain("a \\| \\<b\\>")
    expect(md).toContain("Of 2 visible parts")
    expect(md).not.toContain("Cable cut list")
    expect(mdCell("a\nb")).toBe("a b")
  })

  it("the report has a power budget when the schematic solves (PLAN 19.5)", () => {
    const d = doc()
    const mass = massSummary(d, [], () => null)
    const point = (power: number) => ({ power, volts: 9, amps: power / 9 })
    const power = {
      solved: true,
      sources: [
        { node: "b", label: "Pack", now: point(9), worst: point(18), life: { now: 2, worst: 0.5 } },
      ],
      loads: [{ node: "m", label: "Motor", now: 9, worst: 18 }],
      total: { now: 9, worst: 18 },
      onlyWorst: [{ code: "brownout", severity: "warning" as const, message: "Low.", nodes: [] }],
    }
    const base = { project: "Rig", date: "2026-12-26", ...billOfMaterials(d), mass, cables: [] }
    const md = bomMarkdown({ ...base, power })
    expect(md).toContain("| Pack | 9 W | 18 W | 9 V | 9 V | 2 h | 30 min |")
    expect(md).toContain("| Total | 9 W | 18 W |")
    expect(md).toContain("- Low.")
    expect(bomMarkdown({ ...base, power: { ...power, solved: false } })).not.toContain("Power")
  })
})
