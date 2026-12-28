import type { Page } from "@playwright/test"
import { expect, test, type E2EWindow } from "./fixtures"
import { addBlock, block, port, wire } from "./schematicHelpers"

// Phase 19: the power budget and a sweep, over a battery and a resistor.

async function circuit(page: Page) {
  await page.getByRole("button", { name: "Maximize Schematic" }).click()
  for (const name of ["Battery", "Resistor", "Ground"]) await addBlock(page, name)
  await wire(page, port(page, "Battery 1", "pos"), port(page, "Resistor 1", "a"))
  await wire(page, port(page, "Resistor 1", "b"), port(page, "Ground 1", "gnd"))
  await wire(page, port(page, "Battery 1", "neg"), port(page, "Ground 1", "gnd"))
  await expect(page.getByRole("contentinfo", { name: "Status bar" })).toContainText("Solved")
}

test("the power budget shows the battery's life once its capacity is set", async ({ page }) => {
  await circuit(page)
  await block(page, "Battery 1").click()
  const props = page.getByRole("complementary", { name: "Properties" })
  const capacity = props.getByRole("textbox", { name: /Capacity/ })
  await capacity.fill("0.5")
  await capacity.press("Enter")
  await page.getByRole("button", { name: "Power budget" }).click()
  const sources = page.getByRole("table", { name: "Sources" })
  // 9 V behind 1 Ω into 1 kΩ: 8.99 mA, so 0.5 A·h lasts 55.6 h (2.3 days).
  await expect(sources.getByRole("row", { name: /Voltage/ })).toContainText("8.991 V")
  await expect(sources.getByRole("row", { name: /Lasts/ })).toContainText("2.3 days")
  await expect(page.getByRole("table", { name: "Loads" })).toContainText("Resistor 1")
})

test("a sweep says which resistances work, why, and saves as CSV", async ({ page }) => {
  await circuit(page)
  await page.getByRole("button", { name: "Sweep" }).click()
  const dialog = page.getByRole("dialog", { name: "Sweep" })
  const run = dialog.getByRole("button", { name: "Run" })
  await expect(run).toBeDisabled()
  await dialog.getByRole("combobox", { name: "Block" }).click()
  await page.getByRole("option", { name: "Resistor 1" }).click()
  await dialog.getByRole("combobox", { name: "Parameter" }).click()
  await page.getByRole("option", { name: "Resistance (Ω)" }).click()
  // 9 V: a 0.25 W resistor is over its rating below 322 Ω, and within 10 % of it below 358 Ω.
  await dialog.getByRole("textbox", { name: "Or a list" }).fill("100 330 1k")
  await run.click()
  await expect(dialog.getByRole("status")).toHaveText("1 pass · 1 marginal · 1 fail")
  await dialog.getByRole("button", { name: "Fail at 100" }).click()
  await expect(dialog).toContainText("Resistor 1: power 0.794 W is over its 0.250 W rating.")
  await dialog.getByRole("button", { name: "Export CSV…" }).click()
  const csv = () =>
    page.evaluate(() => (window as unknown as E2EWindow).__E2E__.exportText("Untitled sweep.csv"))
  await expect.poll(csv).toContain("330,marginal,")
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await block(page, "Resistor 1").click() // the project is as it was
  await expect(page.getByRole("textbox", { name: /^Resistance/ })).toHaveValue("1 k")
})
