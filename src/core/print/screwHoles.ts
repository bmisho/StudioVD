// Hole sizes for metric screws (PLAN 21.5), mm.
// Clearance and tapping: TR Fastenings, "Tapping sizes and clearance holes" (coarse threads);
//   Accu's chart has the same tapping drills (M2.5: 2.05) and wider clearance holes (M3: 3.6).
//   Confidence: high for tapping, medium for clearance (fits differ by standard and class).
// Heat-set inserts: Accu, "Threaded insert hole size charts for 3D printing" (−0/+0.1), M2 from
//   its FAQ (3.0 to 3.2) and QIDI's table (3.2); QIDI has 5.7 and 6.5 for M4 and M5.
//   Confidence: medium, because inserts differ by maker. Read on 2026-12-28.

interface ScrewSize {
  name: string
  nominal: number
  tap: number
  clearance: number
  insert?: number
}

export const SCREW_SIZES: readonly ScrewSize[] = [
  { name: "M2", nominal: 2, tap: 1.6, clearance: 2.4, insert: 3.2 },
  { name: "M2.5", nominal: 2.5, tap: 2.05, clearance: 2.9 },
  { name: "M3", nominal: 3, tap: 2.5, clearance: 3.4, insert: 4 },
  { name: "M4", nominal: 4, tap: 3.3, clearance: 4.5, insert: 5.6 },
  { name: "M5", nominal: 5, tap: 4.2, clearance: 5.5, insert: 6.4 },
  { name: "M6", nominal: 6, tap: 5, clearance: 6.6 },
  { name: "M8", nominal: 8, tap: 6.8, clearance: 9 },
]

const NEAR = 0.06
const INSERT_NEAR = 0.15

/** What a hole of this diameter suits, the likeliest use first; empty when nothing usual. */
export function holeSuits(diameterMm: number, heatSet: boolean): string[] {
  const d = diameterMm
  const found: { text: string; off: number }[] = []
  for (const { name, nominal, tap, clearance, insert } of SCREW_SIZES) {
    const add = (text: string, size: number) => found.push({ text, off: Math.abs(d - size) })
    // Half a millimetre more still guides the screw; past that it is some other hole.
    if (d >= clearance - NEAR && d <= clearance + 0.5) add(`lets ${name} through`, clearance)
    else if (d >= nominal - NEAR && d < clearance)
      add(`tight for ${name}, which wants ${clearance} mm to pass`, nominal)
    if (Math.abs(d - tap) <= NEAR) add(`for tapping ${name}`, tap)
    if (heatSet && insert !== undefined && Math.abs(d - insert) <= INSERT_NEAR)
      add(`for a heat-set ${name} insert`, insert)
  }
  return found.sort((a, b) => a.off - b.off).map((f) => f.text)
}
