import type { CutRow } from "@/core/connectors/cutList"
import type { PowerBudget } from "@/core/sim/analysis/powerBudget"
import { hoursText, quantity } from "@/core/sim/format"
import type { MassSummary } from "@/core/physics/massSummary"
import { massText, momentsText, pointText } from "@/core/physics/massText"
import { csvText } from "@/core/util/csv"
import type { BomRow, BomTotals } from "./bom"
import { MAKE_METHOD_LABELS } from "./bomEdit"

// The bill of materials as text: a CSV for a spreadsheet, a Markdown report to read (PLAN 18.5).

/** Two decimals, up to four for the price of a washer; the currency code after it, if any. */
export function moneyText(amount: number, currency = ""): string {
  const n = amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  return currency ? `${n} ${currency}` : n
}

/** "12.50 EUR + 3.00 USD", with how many lines have no cost and so are missing from it. */
export function costsText({ costs, uncostedRows }: BomTotals): string {
  if (costs.length === 0) return "No costs set"
  const sum = costs.map((c) => moneyText(c.amount, c.currency || "(no currency)")).join(" + ")
  if (uncostedRows === 0) return sum
  return `${sum} (${uncostedRows} ${uncostedRows === 1 ? "line" : "lines"} without a cost)`
}

/** Sums of prices carry float noise (0.1 + 0.2); masses need no more than a microgram. */
const tidy = (x: number, digits: number) => Number(x.toFixed(digits))

const CSV_HEADER = [
  "Name",
  "Quantity",
  "Part number",
  "Vendor",
  "Made by",
  "Material",
  "Mass each (kg)",
  "Mass (kg)",
  "Unit cost",
  "Cost",
  "Currency",
  "Lead time (days)",
  "Note",
]

/** One row per line, numbers with a decimal point and no totals row, so a spreadsheet can sum. */
export function bomCsv(rows: readonly BomRow[]): string {
  const lines = rows.map(({ bom, ...r }) => [
    r.name,
    r.quantity,
    bom.partNumber ?? "",
    bom.vendor ?? "",
    bom.method ? MAKE_METHOD_LABELS[bom.method] : "",
    r.material,
    tidy(r.massEachKg, 9),
    tidy(r.massKg, 9),
    bom.unitCost ?? "",
    r.cost === null ? "" : tidy(r.cost, 6),
    bom.currency ?? "",
    bom.leadTimeDays ?? "",
    bom.note ?? "",
  ])
  return csvText([CSV_HEADER, ...lines])
}

/** User text as literal Markdown in one table cell: no markup, no HTML, no line breaks. */
export const mdCell = (text: string | number): string =>
  String(text)
    .replace(/\s+/g, " ")
    .replace(/[\\`*_[\]|<>&#~]/g, "\\$&")

const table = (header: string[], rows: (string | number)[][]) =>
  [header, header.map(() => "---"), ...rows.map((r) => r.map(mdCell))]
    .map((r) => `| ${r.join(" | ")} |`)
    .join("\n")

export interface BomReport {
  project: string
  /** YYYY-MM-DD. */
  date: string
  rows: readonly BomRow[]
  totals: BomTotals
  /** Of the visible parts at the design pose. */
  mass: MassSummary
  cables: readonly CutRow[]
  /** The schematic's, when it has one that solves. */
  power?: PowerBudget | null
}

const NO_LIFE = "not known"

/** Sources and loads now and with every motor and servo stalled (PLAN 19.5). */
function powerText({ sources, loads, total, onlyWorst }: PowerBudget): string {
  const life = (h: number | null) => (h === null ? NO_LIFE : hoursText(h))
  const watts = (w: number) => quantity(w, "W")
  const out = [
    "As the schematic is set now, and at worst: every motor and servo stalled. Electrical power only.",
    table(
      ["Source", "Gives now", "At worst", "Voltage now", "At worst", "Life now", "At worst"],
      sources.map((s) => [
        s.label,
        watts(s.now.power),
        watts(s.worst.power),
        quantity(s.now.volts, "V"),
        quantity(s.worst.volts, "V"),
        life(s.life.now),
        life(s.life.worst),
      ])
    ),
    table(
      ["Load", "Uses now", "At worst"],
      [
        ...loads.map((l) => [l.label, watts(l.now), watts(l.worst)]),
        ["Total", watts(total.now), watts(total.worst)],
      ]
    ),
  ]
  if (onlyWorst.length > 0)
    out.push(["Only at worst:", "", ...onlyWorst.map((d) => `- ${mdCell(d.message)}`)].join("\n"))
  return out.join("\n\n")
}

/** The report: totals, parts, mass properties and the cable cut list. */
export function bomMarkdown({
  project,
  date,
  rows,
  totals,
  mass,
  cables,
  power,
}: BomReport): string {
  const lead = totals.longestLead
  const made = totals.methods.map((m) => `${m.quantity} × ${MAKE_METHOD_LABELS[m.method]}`)
  const out = [
    `# ${mdCell(project)}: bill of materials`,
    `StudioVD, ${date}`,
    "## Totals",
    [
      `- Parts: ${totals.partCount} (${rows.length} different)`,
      `- Mass: ${massText(totals.massKg)}`,
      `- Cost: ${costsText(totals)}`,
      ...(lead ? [`- Longest lead time: ${lead.days} days (${mdCell(lead.name)})`] : []),
      ...(made.length > 0 ? [`- Made by: ${made.join(", ")}`] : []),
    ].join("\n"),
    "## Parts",
    table(
      [
        "Name",
        "Qty",
        "Part number",
        "Vendor",
        "Made by",
        "Material",
        "Mass",
        "Cost",
        "Lead (days)",
        "Note",
      ],
      rows.map(({ bom, ...r }) => [
        r.name,
        r.quantity,
        bom.partNumber ?? "",
        bom.vendor ?? "",
        bom.method ? MAKE_METHOD_LABELS[bom.method] : "",
        r.material,
        massText(r.massKg),
        r.cost === null ? "" : moneyText(r.cost, bom.currency),
        bom.leadTimeDays ?? "",
        bom.note ?? "",
      ])
    ),
    "## Mass properties",
    `Of ${mass.partCount} visible ${mass.partCount === 1 ? "part" : "parts"}, at the design pose.`,
    [
      `- Mass: ${massText(mass.massKg)}`,
      `- Centre of gravity: ${pointText(mass.cogMm)}`,
      `- Principal moments: ${momentsText(mass.principal.values)} kg·mm²`,
      ...(mass.estimated.length > 0
        ? [`- Estimated: ${mass.estimated.length} of ${mass.partCount} parts`]
        : []),
    ].join("\n"),
  ]
  if (power?.solved && power.sources.length > 0) out.push("## Power budget", powerText(power))
  if (cables.length > 0)
    out.push(
      "## Cable cut list",
      table(
        ["Cable", "Colour", "Diameter (mm)", "Wires", "Length (mm)", "Note"],
        cables.map((c) => [
          c.name,
          c.colour,
          c.diameterMm,
          c.wires === 2 ? "twisted pair" : 1,
          c.lengthMm,
          c.shortMm > 0 ? `too short by ${c.shortMm} mm` : "",
        ])
      )
    )
  return `${out.join("\n\n")}\n`
}
