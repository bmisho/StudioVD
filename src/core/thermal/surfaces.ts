// What a surface radiates and when a plastic gives way (PLAN 23.2, 23.4), by built-in material.
// Each value names its source; all were read on 2026-12-28. A material not listed is unknown.

/**
 * Emissivity of bare metals: Engineering ToolBox, "Emissivity Coefficients" (at 300 K):
 * commercial aluminium sheet 0.09, polished steel 0.07, polished stainless 0.075, dull brass
 * 0.22, polished copper 0.023 to 0.052. Confidence: low, since paint, anodizing or rust raise
 * them to 0.8 and more; the bare value gives the hotter answer.
 */
const METALS: Readonly<Record<string, number>> = {
  "std.aluminium-6061": 0.09,
  "std.steel": 0.07,
  "std.stainless-304": 0.075,
  "std.brass": 0.22,
  "std.copper": 0.05,
}

/** Same table: plastics 0.90 to 0.97, paint 0.96, glass 0.92 to 0.94, rubber 0.86 to 0.94. */
const OTHERS = 0.9

export const emissivityOf = (key: string | null): number =>
  key !== null && Object.hasOwn(METALS, key) ? (METALS[key] ?? OTHERS) : OTHERS

export interface Softening {
  celsius: number
  source: string
}

/**
 * Where a plastic starts to give under a light load: the heat deflection temperature at
 * 0.45 MPa, or the glass transition where that is lower. The lowest found is used; grades differ
 * by 10 K and more, so confidence is medium.
 */
const SOFTENS: Readonly<Record<string, Softening>> = {
  "std.pla": { celsius: 55, source: "Polymaker, PolyMax PLA; 3D-Fuel, Ingeo 4043D" },
  "std.petg": { celsius: 69, source: "Polymaker, PETG" },
  "std.petg-cf": { celsius: 68, source: "Bambu Lab, PETG-CF data sheet (glass transition)" },
  "std.abs": { celsius: 85, source: "3D-Fuel data sheet, ABS (Samsung SD-0150)" },
  "std.pc-clear": { celsius: 111, source: "Polymaker, PolyLite PC" },
  "std.pmma": { celsius: 90, source: "Piedmont Plastics, acrylic 195 °F" },
  "std.pom": { celsius: 125, source: "Piedmont Plastics, acetal 257 °F" },
  "std.pvc": { celsius: 70, source: "Piedmont Plastics, PVC 158 °F" },
}

export const softeningOf = (key: string | null): Softening | null =>
  key !== null && Object.hasOwn(SOFTENS, key) ? (SOFTENS[key] ?? null) : null
