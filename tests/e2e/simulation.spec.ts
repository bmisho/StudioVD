import { expect, test } from "./fixtures"
import { addBlock, block, port, wire } from "./schematicHelpers"

// Phase 12: the solver runs in its worker as the schematic changes (PLAN 12.8, 12.9).

test("a battery, a resistor and a voltmeter solve as they are wired", async ({ page }) => {
  await page.getByRole("button", { name: "Maximize Schematic" }).click()
  const status = page.getByRole("contentinfo", { name: "Status bar" })
  for (const name of ["Battery", "Resistor", "Ground", "Voltmeter"]) await addBlock(page, name)
  await wire(page, port(page, "Battery 1", "pos"), port(page, "Resistor 1", "a"))
  await wire(page, port(page, "Resistor 1", "b"), port(page, "Ground 1", "gnd"))
  await wire(page, port(page, "Battery 1", "neg"), port(page, "Ground 1", "gnd"))
  await wire(page, port(page, "Voltmeter 1", "pos"), port(page, "Resistor 1", "a"))
  await wire(page, port(page, "Voltmeter 1", "neg"), port(page, "Ground 1", "gnd"))
  // 9 V behind 1 Ω into 1 kΩ: 9·1000/1001 V.
  const reading = block(page, "Voltmeter 1").getByTestId("block-readout")
  await expect(reading).toHaveText("8.991 V")
  await expect(status).toContainText("Solved")
  await expect(page.locator("[data-flow]").first()).toBeAttached() // current animates

  // A parameter edit solves again.
  await block(page, "Resistor 1").click()
  const props = page.getByRole("complementary", { name: "Properties" })
  const resistance = props.getByRole("textbox", { name: /Resistance/ })
  await resistance.fill("1")
  await resistance.press("Enter")
  await expect(reading).toHaveText("4.5 V")
  await expect(props.getByRole("region", { name: "Operating point" })).toContainText("4.5 A")

  // The 1 Ω resistor now takes 20 W over its 0.25 W rating: a warning, listed in Results.
  await expect(status).toContainText("warnings")
  await page.getByRole("button", { name: "Results" }).click()
  await expect(page.getByRole("list", { name: "Findings" })).toContainText("rating")
  // The battery supplies, the resistor uses: no negative power (0.2.2).
  const table = page.getByRole("table", { name: "Power by block" })
  const cells = (name: string) =>
    table.getByRole("row", { name: new RegExp(name) }).getByRole("cell")
  await expect(cells("Battery 1")).toHaveText(["Battery 1", /\d W$/, ""])
  await expect(cells("Resistor 1")).toHaveText(["Resistor 1", "", /\d W$/])
  await expect(table).not.toContainText(/[-\u2212]/)
})

test("a circuit without ground says what to add", async ({ page }) => {
  await page.getByRole("button", { name: "Maximize Schematic" }).click()
  await addBlock(page, "Battery")
  await addBlock(page, "Resistor")
  await wire(page, port(page, "Battery 1", "pos"), port(page, "Resistor 1", "a"))
  await wire(page, port(page, "Resistor 1", "b"), port(page, "Battery 1", "neg"))
  await expect(page.getByRole("contentinfo", { name: "Status bar" })).toContainText("Errors")
  await page.getByRole("button", { name: "Results" }).click()
  await expect(page.getByRole("list", { name: "Findings" })).toContainText("add a Ground block")
})

test("a time run drains a tank through its holes, played back on the timeline (Phase 17)", async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.getByRole("button", { name: "Maximize Schematic" }).click()
  await addBlock(page, "Open tank")
  await addBlock(page, "Holes")
  await wire(page, port(page, "Open tank 1", "bottom"), port(page, "Holes 1", "a"))
  await wire(page, port(page, "Holes 1", "b"), port(page, "Open tank 1", "vent"))
  await block(page, "Open tank 1").click()
  const props = page.getByRole("complementary", { name: "Properties" })
  const level = props.getByRole("textbox", { name: /Level at the start/ })
  await level.fill("0.15")
  await level.press("Enter")

  await page.getByRole("button", { name: "Time run" }).click()
  await page.getByRole("textbox", { name: "Run for (minutes)" }).fill("10")
  await page.getByRole("button", { name: "Run", exact: true }).click()
  const timeline = page.getByRole("region", { name: "Time run" })
  await expect(timeline.getByRole("slider", { name: "Time" })).toBeVisible({ timeout: 30_000 })
  const values = timeline.getByRole("list", { name: "Values now" })
  await expect(values).toContainText("Open tank 1 level")
  const mm = async () => {
    const text = (await values.locator("li").first().textContent()) ?? ""
    const m = /([\d.]+)\s*(m|mm)\s*$/.exec(text)
    return m ? Number(m[1]) * (m[2] === "m" ? 1000 : 1) : NaN
  }
  const start = await mm()
  expect(start).toBeCloseTo(150, 0)
  await timeline.getByRole("slider", { name: "Time" }).press("End")
  await expect.poll(mm).toBeLessThan(start - 10) // drained a good part over ten minutes
  await expect(timeline).toContainText("10:00 / 10:00")
  await timeline.getByRole("button", { name: "Close the time run" }).click()
  await expect(timeline).toBeHidden()
})
