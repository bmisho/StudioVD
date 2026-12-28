import { CD_ORIFICE, G, standpipeFlow, volumeAt, type TankShape } from "./hydro"

// Flood-and-drain sizing (Phase 17.5): what a tray with bleed holes and an overflow standpipe
// does under a steady inflow, in closed form where one exists and by bisection or quadrature
// over the same laws as the solver's blocks (hydro.ts) where it does not. SI throughout.

/** Bleed holes in the floor, draining freely (n·Cd·A summed over every hole block). */
export interface FloorHoles {
  /** Σ n·Cd·(π/4)·d², m². 0 for no holes. */
  cdArea: number
}

export interface Overflow {
  diameter: number
  /** Rim above the tray floor, m. */
  height: number
}

export interface Tray {
  shape: TankShape
  holes: FloorHoles
  standpipes: readonly Overflow[]
  /** Level the run starts from, m. */
  start: number
}

const holeFlow = (h: FloorHoles, head: number) =>
  head > 0 ? h.cdArea * Math.sqrt(2 * G * head) : 0

const pipeFlow = (pipes: readonly Overflow[], level: number) =>
  pipes.reduce((q, p) => q + standpipeFlow(p.diameter, level - p.height), 0)

/** Water leaving the tray at `level`, m³/s. */
export const outflow = (t: Tray, level: number): number =>
  holeFlow(t.holes, level) + pipeFlow(t.standpipes, level)

/** Rise needs this much area per metre at `level` (voids inside the media), m². */
const storage = (s: TankShape, level: number) =>
  level < s.mediaHeight ? s.area * s.porosity : s.area

/** The lowest standpipe rim (the level the tray floods to), or the tank's rim with none. */
export const floodLevel = (t: Tray): number =>
  Math.min(t.shape.height, ...t.standpipes.map((p) => p.height))

/** Bisection on an increasing function: the x in [lo, hi] where f(x) = target. */
function solveUp(f: (x: number) => number, target: number, lo: number, hi: number): number {
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (f(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * The level a steady inflow `q` (m³/s) holds: where everything leaving matches it. Infinity
 * when even a level at the rim lets out less (the tray overflows its rim).
 */
export function heldLevel(t: Tray, q: number): number {
  if (q <= 0) return 0
  if (outflow(t, t.shape.height) < q) return Infinity
  return solveUp((h) => outflow(t, h), q, 0, t.shape.height)
}

/** ∫ storage(h)/rate(h) dh from a to b (a < b), Simpson's rule on √-spaced points. */
function timeOver(s: TankShape, rate: (h: number) => number, a: number, b: number): number {
  // h = u², so dh = 2u du: the √h of the hole law becomes smooth in u.
  const [ua, ub] = [Math.sqrt(a), Math.sqrt(b)]
  const n = 400
  const step = (ub - ua) / n
  let sum = 0
  for (let i = 0; i <= n; i++) {
    const u = ua + i * step
    const h = u * u
    const w = i === 0 || i === n ? 1 : i % 2 ? 4 : 2
    const r = rate(h)
    if (!(r > 0)) return Infinity
    sum += (w * storage(s, h) * 2 * u) / r
  }
  return (sum * step) / 3
}

/**
 * Seconds for a steady inflow `q` to raise the tray from its start level to the flood level
 * (the standpipe's rim). Infinity when the holes take all of `q` before that: the tray then
 * stops at `heldLevel`.
 */
export function timeToFlood(t: Tray, q: number): number {
  const top = floodLevel(t)
  if (t.start >= top) return 0
  if (q <= holeFlow(t.holes, top)) return Infinity
  return timeOver(t.shape, (h) => q - holeFlow(t.holes, h), t.start, top)
}

/**
 * Seconds for the tray to drain from `from` to empty once the inflow stops. Below the lowest
 * standpipe rim only the holes drain it, and within a band of constant storage S
 * t = 2·S·(√h₁ − √h₂)/(Cd·A·√(2g)) exactly; above the rim the standpipes help (quadrature).
 */
export function timeToDrain(t: Tray, from: number): number {
  if (from <= 0) return 0
  const k = t.holes.cdArea * Math.sqrt(2 * G)
  if (k <= 0) return Infinity
  const top = floodLevel(t)
  const above = from > top ? timeOver(t.shape, (h) => outflow(t, h), top, from) : 0
  const h1 = Math.min(from, top)
  const cut = t.shape.mediaHeight
  const band = (a: number, b: number) =>
    (2 * storage(t.shape, (a + b) / 2) * (Math.sqrt(b) - Math.sqrt(a))) / k
  const below = cut > 0 && cut < h1 ? band(0, cut) + band(cut, h1) : band(0, h1)
  return above + below
}

/**
 * Diameter for `holes` bleed holes (Cd 0.61) that drain a full tray (flood level, no
 * standpipe flow) in `seconds`. Drain time goes as 1/d², so from the time t₁ a 1 m hole
 * would take, d = √(t₁/t) m (exact).
 */
export function bleedDiameterFor(t: Tray, holes: number, seconds: number): number {
  if (holes <= 0 || seconds <= 0) return Infinity
  const unit = (holes * CD_ORIFICE * Math.PI) / 4 // n·Cd·A at d = 1 m
  const tUnit = timeToDrain({ ...t, holes: { cdArea: unit }, standpipes: [] }, floodLevel(t))
  return Math.sqrt(tUnit / seconds)
}

/**
 * The smallest standpipe bore that carries all of `q` (the holes counted as blocked, since
 * roots and grit block them first) with its water still below the tank's rim. Infinity when
 * the rim leaves no room above the standpipe.
 */
export function standpipeDiameterFor(rimAbovePipe: number, q: number): number {
  if (q <= 0) return 0
  if (rimAbovePipe <= 0) return Infinity
  let hi = 0.01
  while (standpipeFlow(hi, rimAbovePipe) < q) if ((hi *= 2) > 10) return Infinity
  return solveUp((d) => standpipeFlow(d, rimAbovePipe), q, 0, hi)
}

/** Water the tray holds between empty and `level`, m³ (for the reservoir it leaves). */
export const trayWater = (t: Tray, level: number): number =>
  volumeAt(t.shape, Math.min(level, t.shape.height))
