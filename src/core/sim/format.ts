import type { Domain } from "@/core/schema"
import { formatSi } from "./siText"

// Results as people read them (PLAN 12.9): SI prefixes glued to their unit ("4.7 mA", "9 V").

/** Effort and flow units per conserved domain. */
export const DOMAIN_UNITS: Readonly<Record<Domain, readonly [string, string]>> = {
  electrical: ["V", "A"],
  mechRotational: ["rad/s", "N·m"],
  mechTranslational: ["m/s", "N"],
  fluid: ["Pa", "kg/s"],
  light: ["cd", ""],
  data: ["", ""],
}

/** `0.0047, "A"` → "4.7 mA"; `9, "V"` → "9 V"; no unit → the number. */
export function quantity(value: number, unit: string): string {
  if (!Number.isFinite(value)) return "—"
  // Tiny leftovers of the solver (gmin, round-off) read as zero.
  const shown = formatSi(Math.abs(value) < 1e-12 ? 0 : value)
  if (!unit) return shown
  return /[TGMkmµnp]$/.test(shown) ? `${shown}${unit}` : `${shown} ${unit}`
}

/** A signal value as text (bools as on/off). */
export const signalText = (v: number | boolean | string | undefined, unit = ""): string =>
  v === undefined
    ? "—"
    : typeof v === "boolean"
      ? v
        ? "on"
        : "off"
      : typeof v === "string"
        ? v
        : quantity(v, unit)

/** A time of a run as a clock: "0:45", "12:30", "1:02:05" (h:mm:ss past an hour). */
export function clockText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
  const two = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

/** Hours of battery life: "4.8 h", "12 min", "3.2 days" past two days. */
export function hoursText(hours: number): string {
  if (hours < 1) return `${Number((hours * 60).toPrecision(2))} min`
  return hours < 48
    ? `${Number(hours.toPrecision(2))} h`
    : `${Number((hours / 24).toPrecision(2))} days`
}
