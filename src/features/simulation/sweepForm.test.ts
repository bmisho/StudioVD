import { describe, expect, it } from "vitest"
import { schematic } from "@/core/sim/engine/testing"
import { axisName, axisValues, EMPTY_AXIS, EMPTY_SWEEP, pickParam, sweepSpec } from "./sweepForm"

describe("the sweep dialog's fields (PLAN 19.6)", () => {
  it("a picked parameter starts from half to double its value, within its bounds", () => {
    const b = schematic()
    const r = b.block("electrical.resistor@1", { resistance: 4700 }, "R1")
    const led = b.block("electrical.potentiometer@1", { position: 0.8 }, "RV1")
    const axis = pickParam(b.doc, { ...EMPTY_AXIS, node: r }, "resistance")
    expect([axis.from, axis.to]).toEqual(["2.35 k", "9.4 k"])
    expect(pickParam(b.doc, { ...EMPTY_AXIS, node: led }, "position").to).toBe("1")
    expect(axisName(b.doc, { node: r, param: "resistance", values: [] })).toBe("R1 Resistance (Ω)")
  })

  it("reads a range, or a list instead, each value once", () => {
    expect(axisValues({ ...EMPTY_AXIS, from: "1k", to: "2k", count: "3" })).toEqual([
      1000, 1500, 2000,
    ])
    expect(axisValues({ ...EMPTY_AXIS, from: "1", list: "3,3 5; 9 5" })).toEqual([3.3, 5, 9])
    expect(axisValues({ ...EMPTY_AXIS, from: "x", to: "2" })[0]).toBeNaN()
    expect(sweepSpec({ ...EMPTY_SWEEP, margin: "12,5" }).margin).toBe(0.125)
  })
})
