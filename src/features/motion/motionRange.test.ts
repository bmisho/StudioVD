import { describe, expect, it } from "vitest"
import { clashMeetings, type Clash, type MotionSample } from "@/core/physics/motionResult"
import { coordinate, defaultRange, freeLimits } from "./motionRange"

describe("motion range (PLAN 20.3)", () => {
  it("starts from the mate's limits, or a turn or 20 mm either way", () => {
    expect(defaultRange({ type: "revolute" })).toEqual({ from: -180, to: 180, step: 5 })
    const limits = { min: -Math.PI / 2, max: Math.PI / 4 }
    expect(defaultRange({ type: "revolute", limits })).toEqual({ from: -90, to: 45, step: 5 })
    expect(defaultRange({ type: "prismatic", limits: { min: 0, max: 80 } })).toEqual({
      from: 0,
      to: 80,
      step: 2,
    })
  })

  it("rounds the free range inwards for limits, not past a round number", () => {
    const l = freeLimits("prismatic", { min: -10, max: 20.1599 })
    expect(l).toEqual({ min: -10, max: 20.15 })
    const t = freeLimits("revolute", { min: -Math.PI / 2, max: 0.75 }) // 42.97…°
    expect(coordinate("revolute", t.min)).toBe("-90.0°")
    expect(coordinate("revolute", t.max)).toBe("42.9°")
  })

  it("names each pair once a side, where it starts and where it is worst", () => {
    const clash = (a: string, depthMm: number) =>
      ({ a, b: "x", depthMm, at: [0, 0, 0] }) as unknown as Clash
    const at = (q: number, ...clashes: Clash[]): MotionSample => ({
      q,
      clashes,
      cables: [],
      overLimits: [],
    })
    const samples = [
      at(-2, clash("p", 1)),
      at(-1),
      at(0),
      at(1, clash("p", 1)),
      at(2, clash("p", 3), clash("r", 1)),
      at(3, clash("p", 2)),
    ]
    expect(
      clashMeetings({ samples }, 0).map((m) => [m.item.a, m.item.depthMm, m.first, m.worst])
    ).toEqual([
      ["p", 3, 3, 4],
      ["p", 1, 0, 0],
      ["r", 1, 4, 4],
    ])
  })
})
