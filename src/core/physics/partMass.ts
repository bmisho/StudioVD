import type { Part, SceneDocument, Vec3 } from "@/core/schema"
import { densityKgM3ToKgMm3 } from "@/core/units"

/**
 * Density for parts without a material: steel, 7850 kg/m³ (EN 1991-1-1 Annex A and steel design
 * guides; `docs/research/materials.json`).
 */
export const DEFAULT_DENSITY_KG_M3 = 7850

/** Where a part's mass came from: the user's override, its closed mesh, or its bounding box. */
export type MassBasis = "override" | "closedMesh" | "box"

export interface PartMass {
  massKg: number
  basis: MassBasis
  /** Centre of mass in part-local mm: the override, else the mesh centroid, else the box centre. */
  comLocalMm: Vec3
  boxMinMm: Vec3
  boxMaxMm: Vec3
}

type MassSource = Pick<SceneDocument, "assets" | "materials">

/**
 * A part's mass, the one test mode simulates and the mass summary adds up (PLAN 10.1, 18.1):
 * the override, else density × the closed mesh's volume, else density × its box (an open
 * shell has no volume to trust). Never massless: a flat import still weighs a milligram.
 */
export function partMass(doc: MassSource, part: Part): PartMass {
  const asset = Object.hasOwn(doc.assets, part.assetId) ? doc.assets[part.assetId] : undefined
  const { min, max } = asset?.bboxMm ?? { min: [0, 0, 0] as Vec3, max: [0, 0, 0] as Vec3 }
  const material =
    part.materialId !== null && Object.hasOwn(doc.materials, part.materialId)
      ? doc.materials[part.materialId]
      : undefined
  const density = densityKgM3ToKgMm3(material?.densityKgM3 ?? DEFAULT_DENSITY_KG_M3)
  const closed = asset?.watertight === true && (asset.volumeMm3 ?? 0) > 0
  const box = (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2])
  const volume = closed ? (asset.volumeMm3 ?? 0) : box
  const centre: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  const override = part.massOverrideKg
  return {
    massKg: override ?? Math.max(density * volume, 1e-6),
    basis: override !== undefined ? "override" : closed ? "closedMesh" : "box",
    comLocalMm: part.comOverrideMm ?? (closed ? asset.centroidMm : undefined) ?? centre,
    boxMinMm: [...min],
    boxMaxMm: [...max],
  }
}
