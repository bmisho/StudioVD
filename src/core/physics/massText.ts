import type { Vec3 } from "@/core/schema"
import type { EstimateReason } from "./massSummary"
import type { Support } from "./supportPolygon"

// What the Mass properties section and the BOM report show (PLAN 18.2, 18.5). Pure strings.

const grouped = (x: number, digits: number) =>
  x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** Grams below a kilogram (one decimal), else kilograms (three decimals). */
export function massText(kg: number): string {
  return kg < 1 ? `${grouped(kg * 1000, 1)} g` : `${grouped(kg, 3)} kg`
}

/** A world point in mm, one decimal per axis. */
export function pointText(p: Vec3): string {
  return `${p.map((x) => grouped(Object.is(x, -0) ? 0 : x, 1)).join(", ")} mm`
}

/** Four significant figures, grouped (principal moments span many decades). */
const sig = (x: number) => {
  if (x === 0) return "0"
  const digits = Math.max(0, 3 - Math.floor(Math.log10(Math.abs(x))))
  return grouped(x, Math.min(digits, 6))
}

/** Principal moments of inertia, largest first, in kg·mm² (the unit is left to the label). */
export function momentsText(values: Vec3): string {
  return `${values.map((v) => sig(Math.max(v, 0))).join(" / ")}`
}

const REASONS: Record<EstimateReason, string> = {
  openMesh: "open mesh (box used)",
  notLoaded: "mesh not loaded yet (box used)",
  massOverride: "mass set by hand",
  comOverride: "centre of mass set by hand",
}

/** Why a part's share is an estimate, for the inspector and the report. */
export function reasonsText(reasons: readonly EstimateReason[]): string {
  return reasons.map((r) => REASONS[r]).join(", ")
}

/** How the parts stand on the ground plane (PLAN 18.7). */
export function supportText(s: Support | null): string {
  if (!s) return "Not on the ground"
  if (s.hull.length < 3) return "Stands on a line or a point"
  const mm = `${grouped(Math.abs(s.marginMm), 1)} mm`
  if (s.marginMm < 0) return `Tips over: CoG ${mm} outside`
  return `${mm} margin, tips at ${grouped(s.tipAngleDeg, 1)}°`
}
