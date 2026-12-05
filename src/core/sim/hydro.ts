// Gravity-fed water (Phase 17): open tanks, holes, overflow pipes and tubes, in SI. Pure, so
// the solver's blocks and the flood-and-drain sizing in Properties use the same formulas.
// Every constant carries its source and how sure it is (CLAUDE.md §12).

/** Standard gravity, m/s² (CGPM 1901: exact by definition). */
export const G = 9.80665

/** Discharge coefficient of a sharp-edged round hole (textbook value 0.60-0.62; medium). */
export const CD_ORIFICE = 0.61

/**
 * Sharp-crested weir: Q = (2/3)·Cd·√(2g)·L·h^1.5 with Cd ≈ 0.62 (Rehbock; Chow, Open-Channel
 * Hydraulics, 1959): about 1.83 m^0.5/s in SI. For the round rim of an overflow pipe this is
 * an estimate (medium-low): bell-mouthed or chamfered rims carry more.
 */
export const WEIR = (2 / 3) * 0.62 * Math.sqrt(2 * G)

/** Below this head (m of water) flows are linearized, so Newton's slope stays finite. */
const SMOOTH_M = 1e-4

/** A signed square root that is linear near zero: √|x| away from it, smooth through it. */
const sqrtSmooth = (x: number, eps: number): number => x / Math.sqrt(Math.abs(x) + eps)

/** Volume flow out through `holes` round holes of `diameter` under `head` m of water, m³/s. */
export function orificeFlow(
  holes: number,
  diameter: number,
  head: number,
  cd = CD_ORIFICE
): number {
  const area = holes * (Math.PI / 4) * diameter * diameter
  return cd * area * Math.sqrt(2 * G) * sqrtSmooth(head, SMOOTH_M)
}

/**
 * Volume flow into an overflow pipe (standpipe) of inner `diameter` with water `over` m above
 * its rim, m³/s: a weir round the rim while shallow, the pipe's mouth as an orifice once
 * drowned; the lesser governs (the usual check for vertical overflow intakes).
 */
export function standpipeFlow(diameter: number, over: number): number {
  if (over <= 0) return 0
  const weir = WEIR * Math.PI * diameter * over ** 1.5
  const drowned = orificeFlow(1, diameter, over)
  return Math.min(weir, drowned)
}

/**
 * Volume flow through a tube of `length` and inner `diameter` driven by `head` m of water
 * beyond its rise, m³/s: Darcy–Weisbach with friction factor `f` plus minor losses `k`
 * (entry, exit, bends). Turbulent; small tubes at low flow are laminar and carry somewhat
 * more (estimated, f 0.03 a typical smooth-tube value).
 */
export function tubeFlow(
  length: number,
  diameter: number,
  head: number,
  f = 0.03,
  k = 1.5
): number {
  const area = (Math.PI / 4) * diameter * diameter
  const losses = (f * length) / Math.max(diameter, 1e-6) + k
  return area * Math.sqrt((2 * G) / losses) * sqrtSmooth(head, SMOOTH_M)
}

/** An open tank's floor area and the media in it (expanded clay, gravel: their void share). */
export interface TankShape {
  area: number
  height: number
  mediaHeight: number
  /** Share of the media's bulk volume water can fill (0-1). */
  porosity: number
}

/** Water volume at `level` m above the floor, m³. */
export function volumeAt(t: TankShape, level: number): number {
  const h = Math.max(0, level)
  const inMedia = Math.min(h, t.mediaHeight)
  return t.area * (t.porosity * inMedia + Math.max(0, h - t.mediaHeight))
}

/** Level for a water volume, m (above the rim when it would overflow). */
export function levelAt(t: TankShape, volume: number): number {
  const v = Math.max(0, volume)
  const mediaVolume = t.area * t.porosity * t.mediaHeight
  if (v <= mediaVolume) return t.porosity > 0 ? v / (t.area * t.porosity) : t.mediaHeight
  return t.mediaHeight + (v - mediaVolume) / t.area
}
