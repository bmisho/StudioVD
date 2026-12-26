import { m3sToLitresPerHour, mToMm } from "../units"
import {
  bleedDiameterFor,
  floodLevel,
  heldLevel,
  standpipeDiameterFor,
  timeToDrain,
  timeToFlood,
  trayWater,
} from "./floodDrain"
import type { TraySetup } from "./floodDrainSetup"

// The flood-and-drain sizing a tank's Properties show (Phase 17.5), as text rows: the
// component only lays them out.

export interface SizingTargets {
  /** Drain time to size the bleed holes for, s. */
  drainSeconds: number
  /** How many bleed holes to share it. */
  holes: number
}

export interface SizingRow {
  label: string
  value: string
  warning?: boolean
}

/** "45 s", "12.5 min", "1.6 h". */
export function durationText(seconds: number): string {
  if (!Number.isFinite(seconds)) return "never"
  if (seconds < 90) return `${Math.round(seconds)} s`
  if (seconds < 5400) return `${(seconds / 60).toFixed(1)} min`
  return `${(seconds / 3600).toFixed(1)} h`
}

const mm = (m: number, digits = 0) => (Number.isFinite(m) ? `${mToMm(m).toFixed(digits)} mm` : "—")
const lph = (q: number) => `${Math.round(m3sToLitresPerHour(q))} L/h`

export function sizingRows(setup: TraySetup, targets: SizingTargets): SizingRow[] {
  const { tray } = setup
  const top = floodLevel(tray)
  const rows: SizingRow[] = [
    { label: "Flood level (standpipe rim)", value: mm(top) },
    { label: "Water at the flood level", value: `${(trayWater(tray, top) * 1000).toFixed(1)} L` },
  ]
  const q = setup.inflow ?? 0
  if (q > 1e-9) {
    rows.push({ label: "Inflow at the fill port", value: lph(q) })
    const held = heldLevel(tray, q)
    const flood = timeToFlood(tray, q)
    rows.push(
      Number.isFinite(flood)
        ? { label: "Time to flood", value: durationText(flood) }
        : {
            label: "Time to flood",
            value: `never: the holes take it all at ${mm(held)}`,
            warning: true,
          }
    )
    rows.push(
      Number.isFinite(held)
        ? { label: "Level the inflow holds", value: mm(held) }
        : { label: "Level the inflow holds", value: "over the rim: it spills", warning: true }
    )
  } else rows.push({ label: "Inflow at the fill port", value: "none in the last solve" })
  const drain = timeToDrain(tray, top)
  rows.push({
    label: "Drain time from the flood level",
    value: drain === Infinity ? "never: no bleed holes" : durationText(drain),
    warning: drain === Infinity,
  })
  const d = bleedDiameterFor(tray, targets.holes, targets.drainSeconds)
  rows.push({
    label: `Bleed holes for ${durationText(targets.drainSeconds)} (${targets.holes}×)`,
    value: Number.isFinite(d) ? mm(d, 1) : "—",
  })
  if (q > 1e-9) {
    const room = tray.shape.height - top
    const bore = standpipeDiameterFor(room, q)
    const now = Math.min(...tray.standpipes.map((p) => p.diameter))
    rows.push({
      label: "Standpipe bore for all of it (holes blocked)",
      value: Number.isFinite(bore)
        ? `${mm(bore, 1)}${tray.standpipes.length ? ` (now ${mm(now, 1)})` : ""}`
        : tray.standpipes.length
          ? "no room under the rim"
          : "add a standpipe below the rim",
      warning: !Number.isFinite(bore) || (tray.standpipes.length > 0 && now < bore),
    })
  }
  return rows
}
