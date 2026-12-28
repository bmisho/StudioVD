// Open-circuit voltage of one battery cell against its state of charge (PLAN 19.2). Only
// curves with a source we could read are here; other chemistries use a fixed voltage.

/** The choices of the battery's Chemistry parameter. */
export const CHEMISTRIES = ["fixed", "li-ion", "lead-acid"] as const

/**
 * Li-ion polymer, one cell: the fit of Chen & Rincón-Mora, "Accurate Electrical Battery Model
 * Capable of Predicting Runtime and I-V Performance" (IEEE Trans. Energy Convers. 2006, eq. 2),
 * from TCL PL-383562 cells (850 mAh): 4.10 V full, falling away steeply below about 10 %.
 * https://rincon-mora.gatech.edu/publicat/jrnls/tec05_batt_mdl.pdf
 */
const lithiumIon = (s: number) =>
  -1.031 * Math.exp(-35 * s) + 3.685 + 0.2156 * s - 0.1178 * s ** 2 + 0.3201 * s ** 3

/**
 * Flooded lead-acid, a rested 12 V battery (six cells) at 0, 25, 50, 75 and 100 %.
 * https://www.victronenergy.com/knowledge-articles/2026/9/15/lead-acid-battery-monitoring
 * (the same values as Discover Battery's table).
 */
const LEAD_ACID_12V = [11.89, 12.06, 12.24, 12.45, 12.65]

function leadAcid(s: number): number {
  const at = s * (LEAD_ACID_12V.length - 1)
  const k = Math.min(Math.floor(at), LEAD_ACID_12V.length - 2)
  const [lo = 0, hi = 0] = LEAD_ACID_12V.slice(k, k + 2)
  return (lo + (hi - lo) * (at - k)) / 6
}

/** Volts of one cell at `charge` (0 empty, 1 full); null for a chemistry without a curve. */
export function cellVoltage(chemistry: unknown, charge: number): number | null {
  const s = Math.min(1, Math.max(0, charge))
  if (chemistry === "li-ion") return lithiumIon(s)
  if (chemistry === "lead-acid") return leadAcid(s)
  return null
}
