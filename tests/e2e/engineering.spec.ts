import type { Page } from "@playwright/test"
import { expect, test, type E2EWindow } from "./fixtures"
import { highlightPixels, insertTestRig, waitForViewport } from "./viewportHelpers"

// PLAN Phase 18: mass properties, BOM records and exports, the centre-of-gravity marker.
test.use({ contextOptions: { reducedMotion: "reduce" } })

const menu = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true }).click()

test("a part's BOM record reaches the dialog and the report; the CoG marker comes and goes", async ({
  page,
}) => {
  await waitForViewport(page)
  await insertTestRig(page)
  await page.keyboard.press("Escape") // nothing selected: the whole assembly
  const mass = page.getByRole("region", { name: "Mass properties" })
  await expect(mass).toContainText("Of 2 visible parts")
  await expect(mass).toContainText("4.748 kg")
  await expect(mass).toContainText("On the ground")

  await expect.poll(() => highlightPixels(page)).toBe(0)
  await mass.getByRole("switch", { name: "Show in 3D" }).click()
  await expect.poll(() => highlightPixels(page)).toBeGreaterThan(0)
  await menu(page, "View")
  const item = page.getByRole("menuitemcheckbox", { name: "Show Centre of Gravity" })
  await expect(item).toBeChecked()
  await item.click()
  await expect.poll(() => highlightPixels(page)).toBe(0)

  const tree = page.getByRole("tree", { name: "Scene graph" })
  await tree.getByRole("treeitem", { name: /^Base/ }).click()
  await page.getByRole("button", { name: "Bill of materials" }).click()
  const fill = async (label: string, text: string) => {
    const field = page.getByLabel(label, { exact: true })
    await field.click()
    await field.pressSequentially(text)
    await field.press("Enter")
  }
  await fill("Part number", "B-1")
  await fill("Currency", "eur")
  await fill("Unit cost", "12,50")
  const cost = page.getByLabel("Unit cost", { exact: true })
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("EUR")
  await page.keyboard.press("Control+z") // the whole typed number is one entry
  await expect(cost).toHaveValue("")
  await page.keyboard.press("Control+y")
  await expect(cost).toHaveValue("12.5")

  await menu(page, "View")
  await menu(page, "Bill of Materials…")
  const dialog = page.getByRole("dialog", { name: "Bill of materials" })
  await expect(dialog).toContainText("12.50 EUR (1 line without a cost)")
  await dialog.getByRole("button", { name: "Export report…" }).click()
  const report = () =>
    page.evaluate(() =>
      (window as unknown as E2EWindow).__E2E__.exportText("Untitled bill of materials.md")
    )
  await expect.poll(report).toContain("| Base | 1 | B-1 |")
  expect(await report()).toContain("- Mass: 4.748 kg")
})
