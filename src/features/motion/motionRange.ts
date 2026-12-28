import type { Mate } from "@/core/schema"
import { degToRad, radToDeg } from "@/core/units"

export type SweepableMate = Mate & { type: "revolute" | "prismatic" }

/** A range as typed: degrees for a hinge, mm for a slider. */
export interface MotionRange {
  from: number
  to: number
  step: number
}

const tidy = (v: number) => Number(v.toFixed(3))
export const toUi = (type: SweepableMate["type"], v: number): number =>
  tidy(type === "revolute" ? radToDeg(v) : v)
export const fromUi = (type: SweepableMate["type"], v: number): number =>
  type === "revolute" ? degToRad(v) : v

/** Its limits, else a full turn or 20 mm either way. */
export function defaultRange({
  type,
  limits,
}: Pick<SweepableMate, "type" | "limits">): MotionRange {
  const turns = type === "revolute"
  if (!limits) return turns ? { from: -180, to: 180, step: 5 } : { from: -20, to: 20, step: 1 }
  const [from, to] = [toUi(type, limits.min), toUi(type, limits.max)]
  return { from, to, step: turns ? 5 : tidy(Math.max((to - from) / 40, 0.01)) }
}

/** A coordinate as text. */
export const coordinate = (type: SweepableMate["type"], q: number): string =>
  type === "revolute" ? `${radToDeg(q).toFixed(1)}°` : `${q.toFixed(2)} mm`

/** The free range as limits, rounded inwards so they stay free. */
export function freeLimits(
  type: SweepableMate["type"],
  free: { min: number; max: number }
): { min: number; max: number } {
  const per = type === "revolute" ? 10 : 100
  const show = (v: number) => (type === "revolute" ? radToDeg(v) : v)
  const back = (v: number) => fromUi(type, v / per)
  // Rounding noise must not cost a whole step: 90° is 1.5707963…, back 90.00000000000001.
  const min = back(Math.ceil(show(free.min) * per - 1e-6))
  const max = back(Math.floor(show(free.max) * per + 1e-6))
  return { min: Math.min(min, max), max: Math.max(min, max) }
}
