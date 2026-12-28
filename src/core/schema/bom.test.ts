import { describe, expect, it } from "vitest"
import { PartBomSchema } from "./bom"

describe("PartBomSchema (PLAN 18.3)", () => {
  it("takes a full record, or any part of one", () => {
    const full = {
      partNumber: "B-1",
      vendor: "Acme",
      unitCost: 12.5,
      currency: "EUR",
      leadTimeDays: 14,
      method: "fdm",
      note: "PETG, 0.2 mm layers",
    }
    expect(PartBomSchema.safeParse(full).success).toBe(true)
    expect(PartBomSchema.safeParse({ unitCost: 3 }).success).toBe(true)
    expect(PartBomSchema.safeParse({}).success).toBe(true)
  })

  it("refuses what a CSV or the inspector could not carry", () => {
    for (const bad of [
      { currency: "eur" },
      { currency: "EURO" },
      { unitCost: -1 },
      { leadTimeDays: 1.5 },
      { method: "magic" },
      { partNumber: "a\nb" },
      { vendor: "" },
      { note: "x".repeat(501) },
      { extra: 1 },
    ])
      expect(PartBomSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false)
  })
})
