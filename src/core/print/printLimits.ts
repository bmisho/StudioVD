// What a printer can make without help (PLAN 21.2, 21.4, 21.5). Rules of thumb, not promises:
// each value names its source; all were read on 2026-12-28. Confidence: medium, because machines,
// materials and settings differ more than the sources do.

export const PRINT_PROCESSES = ["fdm", "sla"] as const
export type PrintProcess = (typeof PRINT_PROCESSES)[number]

export interface PrintLimits {
  label: string
  /** A face sloping less than this from the bed's plane needs support, degrees. */
  supportBelowDeg: number
  minWallMm: number
  minHoleMm: number
  /** Whether brass inserts can be melted in: resin does not melt. */
  heatSet: boolean
  source: string
}

export const PRINT_LIMITS: Readonly<Record<PrintProcess, PrintLimits>> = {
  // University of Zurich, "Design Guideline FDM": 45° without support, 1.0 mm walls, 2.0 mm holes.
  // The University of Louisville's sheet agrees within a little: < 50°, > 0.9 mm, > 2 mm.
  fdm: {
    label: "Filament (FDM)",
    supportBelowDeg: 45,
    minWallMm: 1,
    minHoleMm: 2,
    heatSet: true,
    source: "University of Zurich, Design Guideline FDM",
  },
  // Formlabs "Design Specs" (Form 2, Clear Resin, 0.1 mm layers): 19° from level, walls 0.4 mm,
  // holes 0.8 mm. Heat-set inserts: QIDI, "Heat-set inserts for 3D prints".
  sla: {
    label: "Resin (SLA)",
    supportBelowDeg: 19,
    minWallMm: 0.4,
    minHoleMm: 0.8,
    heatSet: false,
    source: "Formlabs, Design Specs (Form 2)",
  },
}
