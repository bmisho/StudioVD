// @vitest-environment node
import { BoxGeometry, CylinderGeometry, Matrix4, TorusGeometry, type BufferGeometry } from "three"
import { describe, expect, it } from "vitest"
import type { Vec3 } from "@/core/schema"
import { meshOverlap } from "./meshOverlap"
import { solidOf } from "./solid"

function overlap(a: BufferGeometry, b: BufferGeometry, at: Vec3, turn = 0, tolerance = 0.01) {
  const [sa, sb] = [solidOf(a), solidOf(b)]
  if (!sa || !sb) throw new Error("no solid")
  const place = new Matrix4().makeRotationZ(turn).setPosition(...at)
  const run = meshOverlap(sa, new Matrix4(), sb, place, tolerance)
  for (;;) {
    const step = run.next()
    if (step.done) return step.value
  }
}
const cube = () => new BoxGeometry(10, 10, 10)

describe("how deep two parts overlap (PLAN 20.2)", () => {
  it("nothing apart, and nothing for faces that only touch", () => {
    expect(overlap(cube(), cube(), [20, 0, 0])).toBeNull()
    expect(overlap(cube(), cube(), [10, 0, 0])).toBeNull()
    expect(overlap(cube(), cube(), [10, 3, 2])).toBeNull()
  })

  it("a corner's depth, and where it is", () => {
    const o = overlap(cube(), cube(), [8, 7, 6])
    expect(o?.depthMm).toBeCloseTo(2, 6)
    expect(o?.at[0]).toBeGreaterThanOrEqual(3)
    expect(o?.at[0]).toBeLessThanOrEqual(5)
  })

  it("blocks of one width, whose corners all lie on each other's faces", () => {
    expect(overlap(cube(), cube(), [8, 0, 0])?.depthMm).toBeCloseTo(2, 6)
  })

  it("the same part in the same place", () => {
    expect(overlap(cube(), cube(), [0, 0, 0])?.depthMm).toBeGreaterThan(1)
  })

  it("bars that cross with no corner in each other", () => {
    const bar = () => new BoxGeometry(100, 4, 4)
    const o = overlap(bar(), bar(), [0, 0, 3], Math.PI / 2)
    expect(o?.depthMm).toBeCloseTo(1, 6)
    expect(Math.hypot(o?.at[0] ?? 9, o?.at[1] ?? 9)).toBeLessThan(4)
  })

  it("one wholly inside the other, either way round", () => {
    const small = () => new BoxGeometry(2, 2, 2)
    expect(overlap(cube(), small(), [0, 0, 0])?.depthMm).toBeCloseTo(4, 6)
    expect(overlap(small(), cube(), [0, 0, 0])?.depthMm).toBeCloseTo(4, 6)
  })

  it("a pin through a ring's hole touches nothing (no hull is used)", () => {
    const ring = () => new TorusGeometry(10, 2, 24, 48)
    const pin = () => new CylinderGeometry(7, 7, 30, 32).rotateX(Math.PI / 2)
    expect(overlap(ring(), pin(), [0, 0, 0])).toBeNull()
    expect(overlap(ring(), pin(), [1.5, 0, 0])?.depthMm).toBeCloseTo(0.5, 1)
  })
})
