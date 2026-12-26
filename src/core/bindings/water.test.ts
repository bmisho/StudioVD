import { describe, expect, it } from "vitest"
import type { ComponentInstanceId } from "@/core/schema"
import type { SimResult } from "@/core/sim/engine/results"
import { schematic } from "@/core/sim/engine/testing"
import { waterBox, waterOf } from "./water"

describe("water in 3D (PLAN 17.6)", () => {
  it("fills the part a tank is linked to, at the tank's level", () => {
    const b = schematic()
    const tank = b.block("fluid.tank@1", { area: 0.2109, height: 0.215 })
    const loose = b.block("fluid.tank@1", {})
    const c = "c1" as ComponentInstanceId
    const node = b.doc.schematic.nodes[tank]
    if (node) node.componentInstanceId = c
    const doc = { ...b.doc, components: { [c]: { parts: { box: "part-1" } } } } as never
    const result = { signals: { [`${tank}/level`]: 0.08, [`${loose}/level`]: 0.1 } } as never
    expect(waterOf(doc, result as SimResult)).toEqual({
      "part-1": { level: 0.08, area: 0.2109, height: 0.215 },
    })
  })

  it("sits a Eurobox's water on its floor, clear of its walls", () => {
    // 600 × 400 × 220 box: floor 5 mm up (rim 215 mm above it), inside 570 × 370 less corners.
    const bounds = { min: [-300, 0, -200], max: [300, 220, 200] } as const
    const box = waterBox(bounds, { level: 0.1, area: 0.2109, height: 0.215 })
    expect(box?.min[1]).toBeCloseTo(5, 9)
    expect(box?.max[1]).toBeCloseTo(105, 9)
    // Inside is 570 × 370 (15 mm rims), the water 5 mm clear of it: also inside the foot.
    expect(box?.max[0]).toBeCloseTo(280, 9)
    expect(box?.max[2]).toBeCloseTo(180, 9)
    expect(box?.min[0]).toBeCloseTo(-280, 9)
  })

  it("stops at the rim, never outgrows the part, and draws nothing when empty", () => {
    const bounds = { min: [0, 0, 0], max: [100, 100, 100] } as const
    const over = waterBox(bounds, { level: 5, area: 1, height: 0.08 })
    expect(over).toEqual({ min: [5, 20, 5], max: [95, 100, 95] })
    expect(waterBox(bounds, { level: 0, area: 0.005, height: 0.08 })).toBeUndefined()
  })
})
