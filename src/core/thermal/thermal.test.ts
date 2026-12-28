import { describe, expect, it } from "vitest"
import { BUILTIN_MATERIALS } from "@/core/materials/builtinMaterials"
import { closedBox, heatLost, steadyTemperature } from "./cooling"
import { heatReport, type Box, type HotBody } from "./heatReport"
import { emissivityOf, softeningOf } from "./surfaces"

const IN = 0.0254

describe("cooling in still air (PLAN 23.2)", () => {
  it("balances: convection and radiation by hand", () => {
    // 0.01 m², 0.1 m high, 40 K over 25 °C: h = 1.42 (40/0.1)^¼ = 6.3504 W/(m²·K).
    const plate = { areaM2: 0.01, heightM: 0.1, emissivity: 0.9 }
    const convection = 0.01 * 6.3504 * 40
    const radiation = 0.01 * 0.9 * 5.670374419e-8 * (338.15 ** 4 - 298.15 ** 4)
    const watts = heatLost(plate, 65, 25)
    expect(watts).toBeCloseTo(convection + radiation, 3)
    expect(steadyTemperature(plate, watts, 25)).toBeCloseTo(65, 6)
    expect(steadyTemperature(plate, 0, 25)).toBe(25)
    // Bare metal hardly radiates, so it gets hotter.
    expect(steadyTemperature({ ...plate, emissivity: 0.07 }, watts, 25)).toBeGreaterThan(80)
  })

  it("a closed box against a published case, on the warm side", () => {
    // Elliott Electric, "Heat Dissipation in Electrical Enclosures": 48 × 36 × 16 in, sealed,
    // 300 W inside: the air gets 16.7 K warmer than the room.
    const [h, w, d] = [48 * IN, 36 * IN, 16 * IN]
    const areaM2 = 2 * (h * w + h * d + w * d)
    expect(Math.trunc(areaM2 / 0.09290304)).toBe(42) // ft², as they give it
    const { wall, air } = closedBox({ areaM2, heightM: h, emissivity: 0.9 }, 300, 25)
    expect(air - 25).toBeGreaterThan(16.7)
    expect(air - 25).toBeLessThan(16.7 * 1.15)
    expect(wall).toBeLessThan(air)
  })
})

describe("materials (PLAN 23.4)", () => {
  it("only knows built-in ones, and says so of the rest", () => {
    const known = BUILTIN_MATERIALS.filter((b) => softeningOf(b.key)).map((b) => b.key)
    expect(known).toHaveLength(8)
    expect(softeningOf("std.pla")?.celsius).toBe(55)
    expect(softeningOf("std.fr4")).toBeNull()
    expect(softeningOf(null)).toBeNull()
    expect(softeningOf("toString")).toBeNull()
    expect(emissivityOf("std.steel")).toBeLessThan(emissivityOf(null))
  })
})

describe("the report (PLAN 23.3)", () => {
  const surface = { areaM2: 0.002, heightM: 0.02, emissivity: 0.9 }
  const pla = (part: string) => ({ part, material: "PLA", key: "std.pla" })
  const motor: HotBody = {
    id: "m",
    name: "Motor",
    watts: { now: 0.2, worst: 3 },
    surface,
    materials: [{ part: "Can", material: "Steel", key: "std.steel" }],
    touches: [pla("Bracket"), pla("Bracket")],
    box: null,
  }
  const box: Box = {
    id: "b",
    name: "Case",
    surface: { areaM2: 0.02, heightM: 0.05, emissivity: 0.9 },
    materials: [pla("Case")],
  }

  it("names the plastic a hot part sits on, once, and only at worst", () => {
    const r = heatReport([motor], [], 25)
    expect(r.rows[0]?.celsius.now).toBeLessThan(55)
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]?.when).toBe("worst")
    expect(r.findings[0]?.message).toMatch(
      /^Motor reaches \d+ °C on Bracket\. PLA softens at about 55 °C\.$/
    )
  })

  it("adds up what is in a box, and starts from its air", () => {
    const open = heatReport([motor], [], 25).rows[0]?.celsius.worst ?? 0
    const other = { ...motor, id: "n", name: "Driver", touches: [], box: "b" }
    const r = heatReport([{ ...motor, box: "b" }, other], [box], 25)
    expect(r.boxes[0]?.watts).toEqual({ now: 0.4, worst: 6 })
    const { wall, air } = closedBox(box.surface, 6, 25)
    expect(r.boxes[0]?.air.worst).toBeCloseTo(air, 9)
    expect(r.rows[0]?.celsius.worst).toBeGreaterThan(open + 0.5 * (air - 25))
    expect(r.findings.some((f) => f.message.startsWith("The wall of Case"))).toBe(wall >= 55)
  })
})
