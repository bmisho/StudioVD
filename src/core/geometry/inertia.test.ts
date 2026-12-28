import { describe, expect, it } from "vitest"
import { inertiaFromSecond, unitInertia } from "./inertia"
import { boxMesh, cylinderSoup } from "./testing/shapes"

const OFFSET = [500, -300, 1000] as const

describe("unitInertia (PLAN 18.1)", () => {
  it("a box far from its origin: volume, centroid and (w² + h²)/12 per unit mass", () => {
    const mesh = boxMesh(10, 20, 30)
    const moved = mesh.positions.map((x, i) => x + (OFFSET[i % 3] ?? NaN))
    const u = unitInertia(moved, mesh.indices)
    expect(u.volumeMm3).toBeCloseTo(6000, 6)
    u.centroidMm.forEach((x, i) => expect(x).toBeCloseTo(OFFSET[i] ?? NaN, 6))
    const [xx, xy, xz, yy, yz, zz] = inertiaFromSecond(u.secondMm5, 1 / u.volumeMm3)
    expect(xx).toBeCloseTo((20 ** 2 + 30 ** 2) / 12, 5)
    expect(yy).toBeCloseTo((10 ** 2 + 30 ** 2) / 12, 5)
    expect(zz).toBeCloseTo((10 ** 2 + 20 ** 2) / 12, 5)
    for (const off of [xy, xz, yz]) expect(Math.abs(off)).toBeLessThan(1e-6)
  })

  it("a 512-sided cylinder: r²/2 about its axis, (3r² + h²)/12 across it, per unit mass", () => {
    const [r, h] = [10, 40]
    const mesh = cylinderSoup(r, h, 512)
    const u = unitInertia(mesh.positions, mesh.indices)
    const [xx, , , , , zz] = inertiaFromSecond(u.secondMm5, 1 / u.volumeMm3)
    expect(u.volumeMm3 / (Math.PI * r * r * h)).toBeCloseTo(1, 4)
    expect(zz / ((r * r) / 2)).toBeCloseTo(1, 3)
    expect(xx / ((3 * r * r + h * h) / 12)).toBeCloseTo(1, 3)
  })

  it("no triangles: nothing", () => {
    expect(unitInertia([], []).volumeMm3).toBe(0)
  })
})
