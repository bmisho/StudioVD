import { describe, expect, it } from "vitest"
import { unitInertia, type UnitInertia } from "@/core/geometry/inertia"
import { boxMesh } from "@/core/geometry/testing/shapes"
import { quatFromAxisAngle, sub } from "@/core/math/vec3"
import { createTestRig } from "@/core/scene/testRig"
import { createEmptyDocument, type Part, type PartId, type SceneDocument } from "@/core/schema"
import { massSummary } from "./massSummary"
import { DEFAULT_DENSITY_KG_M3 } from "./partMass"

const RHO = DEFAULT_DENSITY_KG_M3 * 1e-9 // kg/mm³
const [MA, MB] = [RHO * 120 * 80 * 60, RHO * 60 * 8 * 60] // the rig's base and leaf

/** The rig's two boxes (120×80×60 base, 60×8×60 leaf) as closed meshes. */
function twoBoxes() {
  const doc: SceneDocument = createEmptyDocument("0.1.0")
  const rig = createTestRig()
  const shapes = new Map<string, UnitInertia>()
  for (const a of rig.assets) {
    const [x, y, z] = sub(a.bboxMm.max, a.bboxMm.min)
    const u = unitInertia(boxMesh(x, y, z).positions, boxMesh(x, y, z).indices)
    doc.assets[a.id] = { ...a, watertight: true, volumeMm3: u.volumeMm3, centroidMm: [0, 0, 0] }
    shapes.set(a.id, u)
  }
  const parts: Part[] = rig.parts.map((p) => ({ ...p, grounded: false }))
  for (const p of parts) doc.parts[p.id] = p
  const [base, leaf] = parts
  if (!base || !leaf) throw new Error("the rig has two parts")
  return { doc, base, leaf, shapeOf: (id: string) => shapes.get(id) ?? null }
}

describe("massSummary (PLAN 18.1)", () => {
  it("one box: ρV, its centre, m(b² + c²)/12", () => {
    const { doc, base, shapeOf } = twoBoxes()
    base.pose.positionMm = [10, 20, 30]
    const s = massSummary(doc, [base.id], shapeOf)
    expect(s.massKg).toBeCloseTo(MA, 12)
    expect(s.cogMm.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([10, 20, 30])
    expect(s.inertiaKgMm2[0]).toBeCloseTo((MA * (80 ** 2 + 60 ** 2)) / 12, 6)
    expect(s.principal.values[0]).toBeCloseTo((MA * (120 ** 2 + 80 ** 2)) / 12, 6)
    expect(s.estimated).toEqual([])
  })

  it("two offset boxes: mass-weighted CoG and the parallel axis theorem", () => {
    const { doc, base, leaf, shapeOf } = twoBoxes()
    base.pose.positionMm = [0, 0, 0]
    leaf.pose.positionMm = [0, 100, 0]
    const s = massSummary(doc, [base.id, leaf.id], shapeOf)
    const y = (MB * 100) / (MA + MB)
    expect(s.cogMm[1]).toBeCloseTo(y, 9)
    const ixx =
      (MA * (80 ** 2 + 60 ** 2)) / 12 +
      MA * y * y +
      (MB * (8 ** 2 + 60 ** 2)) / 12 +
      MB * (100 - y) ** 2
    expect(s.inertiaKgMm2[0]).toBeCloseTo(ixx, 6)
    const iyy = (MA * (120 ** 2 + 60 ** 2)) / 12 + (MB * (60 ** 2 + 60 ** 2)) / 12
    expect(s.inertiaKgMm2[3]).toBeCloseTo(iyy, 6)
  })

  it("rotating a part turns its tensor but not its principal moments", () => {
    const { doc, base, shapeOf } = twoBoxes()
    const before = massSummary(doc, [base.id], shapeOf).principal.values
    base.pose.quaternion = quatFromAxisAngle([Math.SQRT1_2, Math.SQRT1_2, 0], 0.7)
    const after = massSummary(doc, [base.id], shapeOf)
    after.principal.values.forEach((v, i) => expect(v).toBeCloseTo(before[i] ?? NaN, 6))
    expect(Math.abs(after.inertiaKgMm2[1])).toBeGreaterThan(1)
  })

  it("names estimated parts: open mesh, mesh not loaded, overrides", () => {
    const { doc, base, leaf, shapeOf } = twoBoxes()
    const asset = doc.assets[base.assetId]
    if (asset) doc.assets[base.assetId] = { ...asset, watertight: false }
    leaf.massOverrideKg = 2
    leaf.comOverrideMm = [1, 0, 0]
    const s = massSummary(doc, [base.id, leaf.id], shapeOf)
    expect(s.estimated).toEqual([
      { partId: base.id, reasons: ["openMesh"] },
      { partId: leaf.id, reasons: ["massOverride", "comOverride"] },
    ])
    const unloaded = massSummary(doc, [leaf.id], () => null)
    expect(unloaded.estimated[0]?.reasons).toContain("notLoaded")
    expect(unloaded.massKg).toBe(2)
  })

  it("skips missing parts; nothing gives zeros", () => {
    const { doc, shapeOf } = twoBoxes()
    const s = massSummary(doc, ["nope" as PartId], shapeOf)
    expect([s.partCount, s.massKg]).toEqual([0, 0])
  })
})
