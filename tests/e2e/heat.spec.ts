import { expect, test } from "./fixtures"
import { waitForViewport } from "./viewportHelpers"

// Phase 23: how warm the components of an assembly get, listed and coloured in 3D.

test("the pedal's heat: every component in the box, coloured, until the project changes", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await waitForViewport(page)
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "Guitar pedal" }).press("Enter")
  const tree = page.getByRole("tree", { name: "Scene graph" })
  await expect(tree.getByRole("treeitem", { name: /^Connectors/ })).toBeVisible({ timeout: 30_000 })
  const heat = page
    .getByRole("complementary", { name: "Properties" })
    .getByRole("region", { name: "Heat check" })
  await heat.getByRole("button", { name: "Check heat" }).click()
  const table = heat.getByRole("table", { name: "Temperatures" })
  await expect(table).toBeVisible({ timeout: 30_000 })
  await expect(table.getByRole("row", { name: /^Air inside/ })).toHaveCount(1)
  await expect(heat.getByRole("button", { name: "At worst" })).toHaveAttribute("aria-pressed", "true") // prettier-ignore
  await page.screenshot({ path: test.info().outputPath("heat.png") })
  await expect(table.getByRole("row", { name: /^Volume pot/ })).toHaveCount(1)
  await heat.getByRole("button", { name: "Off" }).click()
  await expect(heat.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true")
  // Any change to the project puts the figures away.
  const gravity = page.getByRole("textbox", { name: "Y", exact: true })
  await gravity.fill("-1.62")
  await gravity.press("Enter")
  await expect(table).toHaveCount(0)
})
