import { eigenSymmetric3, type Eigen3, type Sym3 } from "@/core/math/eigen3"
import { add, rotate, scale, sub } from "@/core/math/vec3"
import { inertiaFromSecond, plusScaled, type UnitInertia } from "@/core/geometry/inertia"
import type { AssetId, Part, PartId, Quat, SceneDocument, Vec3 } from "@/core/schema"
import { partMass } from "./partMass"

/** Why a part's share of the summary is an estimate rather than exact (PLAN 18.1). */
export type EstimateReason = "openMesh" | "notLoaded" | "massOverride" | "comOverride"

export interface MassSummary {
  partCount: number
  massKg: number
  /** Centre of gravity, world mm. */
  cogMm: Vec3
  /** Inertia tensor about the CoG in world axes, kg·mm². */
  inertiaKgMm2: Sym3
  /** Principal moments (descending, kg·mm²) and their world axes. */
  principal: Eigen3
  estimated: { partId: PartId; reasons: EstimateReason[] }[]
}

type SummarySource = Pick<SceneDocument, "parts" | "assets" | "materials">

/** R S Rᵀ for a unit quaternion R: a symmetric tensor in part axes, in world axes. */
export function rotateSym(q: Quat, s: Sym3): Sym3 {
  const cols = [rotate(q, [1, 0, 0]), rotate(q, [0, 1, 0]), rotate(q, [0, 0, 1])]
  const m = [
    [s[0], s[1], s[2]],
    [s[1], s[3], s[4]],
    [s[2], s[4], s[5]],
  ]
  const r = (i: number, k: number) => cols[k]?.[i] ?? 0
  const out = (i: number, j: number) => {
    let x = 0
    for (let k = 0; k < 3; k++)
      for (let l = 0; l < 3; l++) x += r(i, k) * (m[k]?.[l] ?? 0) * r(j, l)
    return x
  }
  return [out(0, 0), out(0, 1), out(0, 2), out(1, 1), out(1, 2), out(2, 2)]
}

/** Parallel axis: the inertia of a point mass m at offset d, m(|d|²·1 − ddᵀ). */
const shift = (m: number, d: Vec3): Sym3 => {
  const r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
  return [
    m * (r2 - d[0] * d[0]),
    -m * d[0] * d[1],
    -m * d[0] * d[2],
    m * (r2 - d[1] * d[1]),
    -m * d[1] * d[2],
    m * (r2 - d[2] * d[2]),
  ]
}
const plus = (a: Sym3, b: Sym3): Sym3 => plusScaled(a, b)

interface Piece {
  m: number
  com: Vec3
  inertia: Sym3
}

/** One part's mass, world CoG and inertia about it, and why it is an estimate if it is. */
function piece(doc: SummarySource, part: Part, shapeOf: (assetId: AssetId) => UnitInertia | null) {
  const pm = partMass(doc, part)
  const asset = doc.assets[part.assetId]
  const reasons: EstimateReason[] = []
  if (asset?.watertight !== true) reasons.push("openMesh")
  if (pm.basis === "override") reasons.push("massOverride")
  if (part.comOverrideMm) reasons.push("comOverride")
  const unit = asset?.watertight === true ? shapeOf(part.assetId) : null
  if (asset?.watertight === true && !unit) reasons.push("notLoaded")
  let local: Sym3
  let about: Vec3
  if (unit && unit.volumeMm3 > 0) {
    local = inertiaFromSecond(unit.secondMm5, pm.massKg / unit.volumeMm3)
    about = unit.centroidMm
  } else {
    const [x, y, z] = sub(pm.boxMaxMm, pm.boxMinMm)
    const k = pm.massKg / 12
    local = [k * (y * y + z * z), 0, 0, k * (x * x + z * z), 0, k * (x * x + y * y)]
    about = scale(add(pm.boxMinMm, pm.boxMaxMm), 0.5)
  }
  // Inertia about the part's centre of mass (an overridden CoM moves it off the shape's).
  local = plus(local, shift(pm.massKg, sub(pm.comLocalMm, about)))
  const q = part.pose.quaternion
  const p: Piece = {
    m: pm.massKg,
    com: add(part.pose.positionMm, rotate(q, pm.comLocalMm)),
    inertia: rotateSym(q, local),
  }
  return { piece: p, reasons }
}

/**
 * Mass properties of a set of parts at their design pose (PLAN 18.1): total mass, centre of
 * gravity and the inertia tensor about it, with principal moments and axes. `shapeOf` gives an
 * asset's unit-density inertia when its mesh is loaded. Missing parts and parts without an
 * asset are skipped.
 */
export function massSummary(
  doc: SummarySource,
  partIds: readonly PartId[],
  shapeOf: (assetId: AssetId) => UnitInertia | null
): MassSummary {
  const pieces: Piece[] = []
  const estimated: MassSummary["estimated"] = []
  for (const id of partIds) {
    const part = Object.hasOwn(doc.parts, id) ? doc.parts[id] : undefined
    if (!part || !Object.hasOwn(doc.assets, part.assetId)) continue
    const { piece: p, reasons } = piece(doc, part, shapeOf)
    pieces.push(p)
    if (reasons.length > 0) estimated.push({ partId: id, reasons })
  }
  const massKg = pieces.reduce((s, p) => s + p.m, 0)
  const cogMm: Vec3 =
    massKg > 0
      ? scale(
          pieces.reduce<Vec3>((s, p) => add(s, scale(p.com, p.m)), [0, 0, 0]),
          1 / massKg
        )
      : [0, 0, 0]
  let inertiaKgMm2: Sym3 = [0, 0, 0, 0, 0, 0]
  for (const p of pieces) {
    inertiaKgMm2 = plus(inertiaKgMm2, plus(p.inertia, shift(p.m, sub(p.com, cogMm))))
  }
  return {
    partCount: pieces.length,
    massKg,
    cogMm,
    inertiaKgMm2,
    principal: eigenSymmetric3(inertiaKgMm2),
    estimated,
  }
}
