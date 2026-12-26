import { describe, expect, it } from "vitest"
import { massText, momentsText, pointText, reasonsText } from "./massText"

describe("mass texts (PLAN 18.2)", () => {
  it("grams below a kilogram, kilograms above", () => {
    expect(massText(0.0451)).toBe("45.1 g")
    expect(massText(1234.5678)).toBe("1,234.568 kg")
  })
  it("points, moments and reasons", () => {
    expect(pointText([1.25, -0, -3])).toBe("1.3, 0.0, -3.0 mm")
    expect(momentsText([123456, 12.3456, 0.001234])).toBe("123,456 / 12.35 / 0.001234 kg·mm²")
    expect(reasonsText(["openMesh", "massOverride"])).toBe("open mesh (box used), mass set by hand")
  })
})
