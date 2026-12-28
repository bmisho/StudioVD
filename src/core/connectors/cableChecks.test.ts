import { describe, expect, it } from "vitest"
import type { Vec3 } from "@/core/schema"
import { bendLimit, tightestBend } from "./cableBend"
import type { Cable } from "./cableMesh"
import { cableAwg, conductorOhms, currentLimit } from "./cableWire"

const cable = (extra: Partial<Cable> = {}) =>
  ({ kind: "cable", outerMm: 1.46, lengthMm: 1000, conductors: 1, ...extra }) as Cable

const arc = (r: number, n: number): Vec3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (Math.PI * i) / n
    return [r * Math.cos(a), r * Math.sin(a), 0]
  })

describe("bend radius (PLAN 20.5)", () => {
  it("measures a circle's inside radius, finely or coarsely drawn", () => {
    for (const n of [16, 40, 400]) {
      const r = tightestBend(arc(10, n), 1.5)?.insideMm ?? 0
      expect(Math.abs(r - 9.25) / 9.25).toBeLessThan(0.03)
    }
  })

  it("a straight cable has no bend; one folded back on itself has radius 0", () => {
    expect(
      tightestBend(
        [
          [0, 0, 0],
          [5, 0, 0],
          [10, 0, 0],
        ],
        1
      )
    ).toBeNull()
    expect(
      tightestBend(
        [
          [0, 0, 0],
          [5, 0, 0],
          [0, 0, 0],
        ],
        1
      )?.insideMm
    ).toBe(0)
  })

  it("a sharp corner is a tight bend, a wobble finer than the wire is not", () => {
    const corner = tightestBend(
      [
        [0, 0, 0],
        [10, 0, 0],
        [10, 10, 0],
      ],
      1
    )
    expect(corner?.at).toEqual([10, 0, 0])
    const wobble = Array.from({ length: 200 }, (_, i): Vec3 => [i * 0.1, (i % 2) * 0.01, 0])
    expect(tightestBend(wobble, 1.5)?.insideMm ?? Infinity).toBeGreaterThan(20)
  })

  it("needs twice a wire's diameter, three times a pair's, or what the user set", () => {
    expect(bendLimit(cable()).mm).toBeCloseTo(2.92, 9)
    expect(bendLimit(cable({ conductors: 2 })).mm).toBeCloseTo(8.76, 9)
    expect(bendLimit(cable({ minBendMm: 12 }))).toEqual({ mm: 12, own: true })
  })
})

describe("a cable's wire (PLAN 20.6)", () => {
  it("takes its gauge from its diameter until one is set", () => {
    expect(cableAwg(cable())).toBe(22)
    expect(cableAwg(cable({ awg: 30 }))).toBe(30)
  })

  it("resists as copper of its gauge and length: 22 AWG is 53.0 mΩ a metre at 20 °C", () => {
    expect(conductorOhms(cable()) * 1000).toBeCloseTo(52.96, 1)
    expect(conductorOhms(cable({ awg: 30, lengthMm: 500 }))).toBeCloseTo(0.1693, 3)
  })

  it("is rated from the chart, less in a pair, by the user, or not at all", () => {
    expect(currentLimit(cable())).toEqual({ amps: 8, own: false })
    expect(currentLimit(cable({ conductors: 2 }))?.amps).toBeCloseTo(6.4, 9)
    expect(currentLimit(cable({ maxCurrentA: 3 }))).toEqual({ amps: 3, own: true })
    expect(currentLimit(cable({ awg: 40 }))).toBeNull()
  })
})
