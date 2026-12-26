import { describe, expect, it } from "vitest"
import { bomText, withBomMethod, withBomText } from "./bomEdit"

describe("editing a BOM record as text (PLAN 18.3)", () => {
  it("reads numbers with a point or a comma, and shows them back", () => {
    expect(withBomText(undefined, "unitCost", "12,50")).toEqual({ unitCost: 12.5 })
    expect(withBomText(undefined, "unitCost", "12.")).toEqual({ unitCost: 12 })
    expect(bomText({ unitCost: 12.5 }, "unitCost")).toBe("12.5")
    expect(bomText(undefined, "vendor")).toBe("")
  })

  it("capitalizes a currency code", () => {
    expect(withBomText({ unitCost: 1 }, "currency", "eur")).toEqual({
      unitCost: 1,
      currency: "EUR",
    })
  })

  it("a blank removes the field and keeps the others", () => {
    expect(withBomText({ vendor: "Acme", partNumber: "A" }, "vendor", " ")).toEqual({
      partNumber: "A",
    })
  })

  it("is null for what the record cannot hold", () => {
    expect(withBomText(undefined, "unitCost", "1,234.5")).toBeNull()
    expect(withBomText(undefined, "unitCost", "-3")).toBeNull()
    expect(withBomText(undefined, "leadTimeDays", "1.5")).toBeNull()
    expect(withBomText(undefined, "currency", "EU")).toBeNull()
  })

  it("sets and clears how it is made", () => {
    expect(withBomMethod({ vendor: "Acme" }, "cnc")).toEqual({ vendor: "Acme", method: "cnc" })
    expect(withBomMethod({ method: "cnc" }, undefined)).toEqual({})
  })
})
