import { describe, expect, it } from "vitest"
import { circleAt, polygon, rectangle, roundedRect } from "@/core/generators/mesh/outline"
import { boxMesh } from "@/core/geometry/box"
import { bedFit } from "./bedFit"
import { byDiameter, holesOf } from "./holes"
import { bestUp, overhangsOf, UP_VECTORS } from "./overhang"
import { holeSuits } from "./screwHoles"
import { plate } from "./testing"

const BED = { widthMm: 220, depthMm: 220, heightMm: 250 }

describe("overhangs (PLAN 21.2)", () => {
  // A T, 10 thick: a stem 10 wide and 20 high under a bar 30 wide and 10 high.
  const tee = () =>
    plate(
      polygon([
        [-5, 0],
        [5, 0],
        [5, 20],
        [15, 20],
        [15, 30],
        [-15, 30],
        [-15, 20],
        [-5, 20],
      ]),
      [],
      10
    )

  it("a T needs support under both arms, and none lying down or on its head", async () => {
    const { mesh } = await tee() // outline (u, v) is (x, -z), so its stem points to +z
    const upright = overhangsOf(mesh, UP_VECTORS["z-"], 45)
    expect(upright.areaMm2).toBeCloseTo(2 * 10 * 10, 3)
    expect(upright.bedMm2).toBeCloseTo(10 * 10, 3)
    expect(upright.heightMm).toBeCloseTo(30, 4)
    expect(overhangsOf(mesh, UP_VECTORS["z+"], 45).areaMm2).toBe(0)
    expect(overhangsOf(mesh, UP_VECTORS["y+"], 45)).toMatchObject({ areaMm2: 0, triangles: [] })
    // Of the three without support, flat on its side has most on the bed (500 mm²).
    expect(["y+", "y-"]).toContain(bestUp(mesh, 45))
  })

  it("a slope at the limit is fine, a flatter one is not", async () => {
    const slope = (run: number) =>
      plate(polygon([[0, 0], [10, 0], [10 + run, 10], [0, 10]]), [], 5) // prettier-ignore
    const area = async (run: number) =>
      overhangsOf((await slope(run)).mesh, UP_VECTORS["z-"], 45).areaMm2
    expect(await area(10)).toBe(0) // 45°
    expect(await area(12)).toBeCloseTo(5 * Math.hypot(12, 10), 3) // 39.8°
    expect(overhangsOf((await slope(12)).mesh, UP_VECTORS["z-"], 19).areaMm2).toBe(0) // resin
  })
})

describe("printer fit (PLAN 21.3)", () => {
  const up = UP_VECTORS["y+"]
  it("square on the bed, turned a quarter, across the corners, or not at all", () => {
    expect(bedFit(boxMesh(200, 10, 100), up, BED)).toMatchObject({ fits: true, turnedDeg: 0 })
    const narrow = { ...BED, widthMm: 120 }
    expect(bedFit(boxMesh(100, 10, 200), up, narrow).turnedDeg).toBe(0)
    expect(bedFit(boxMesh(200, 10, 100), up, narrow).fits).toBe(true)
    // 300 × 10 at 45° takes (300 + 10) / √2 = 219.2 mm each way.
    const long = bedFit(boxMesh(300, 10, 10), up, BED)
    expect(long.fits).toBe(true)
    expect(long.sizeMm[0]).toBeLessThanOrEqual(220)
    expect(bedFit(boxMesh(302, 10, 10), up, BED).fits).toBe(false) // 220.6
  })
  it("too tall is too tall however it is turned", () => {
    const r = bedFit(boxMesh(10, 260, 10), up, BED)
    expect(r.fits).toBe(false)
    expect(r.sizeMm[2]).toBeCloseTo(260, 6)
    expect(bedFit(boxMesh(10, 260, 10), UP_VECTORS["x+"], BED).fits).toBe(true)
  })
})

describe("holes (PLAN 21.5)", () => {
  it("finds round holes by diameter, not rounded corners or bosses", async () => {
    const { mesh, faces } = await plate(
      roundedRect(60, 40, 8, 8),
      [circleAt([-20, 0], 1.7, 32), circleAt([20, 0], 1.7, 32), circleAt([0, 5], 4, 48)],
      6
    )
    const found = byDiameter(holesOf(mesh, faces))
    expect(found.map((d) => [Number(d.diameterMm.toFixed(2)), d.holes.length])).toEqual([
      [3.4, 2],
      [8, 1],
    ])
  })

  it("puts the halves of a split bore together, and leaves a half-round notch out", async () => {
    const half = (from: number) =>
      Array.from({ length: 17 }, (_, i) => {
        const a = from + (Math.PI * i) / 16
        return [3 * Math.cos(a), 3 * Math.sin(a)] as const
      })
    const split = await plate(rectangle(20, 20), [[half(0), half(Math.PI)]], 6)
    const [bore, ...others] = holesOf(split.mesh, split.faces)
    expect(others).toEqual([])
    expect(bore?.diameterMm).toBeCloseTo(6, 3)
    // The same arc cut into the plate's edge instead.
    const arc = half(Math.PI).map(([x, y]) => [x, y + 10] as const)
    const first = arc[0] ?? [0, 0]
    const last = arc.at(-1) ?? [0, 0]
    const side = (...p: (readonly [number, number])[]) => p
    const notched = [
      side([-10, -10], [10, -10]),
      side([10, -10], [10, 10]),
      side([10, 10], last),
      [...arc].reverse(),
      side(first, [-10, 10]),
      side([-10, 10], [-10, -10]),
    ]
    const notch = await plate(notched, [], 6)
    expect(notch.faces.some((f) => f.kind === "cylinder")).toBe(true)
    expect(holesOf(notch.mesh, notch.faces)).toEqual([])
  })

  it("says what a diameter suits", () => {
    expect(holeSuits(3.4, true)[0]).toBe("lets M3 through")
    expect(holeSuits(2.5, true)).toContain("for tapping M3")
    expect(holeSuits(3, true)[0]).toContain("tight for M3")
    expect(holeSuits(4, true)).toEqual([
      "for a heat-set M3 insert",
      "tight for M4, which wants 4.5 mm to pass",
    ])
    expect(holeSuits(4, false)).toHaveLength(1)
    expect(holeSuits(30, true)).toEqual([])
  })
})
