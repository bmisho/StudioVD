import { expect, test } from "./fixtures"

// Phase 17.5-17.7: the flood-and-drain example opens, solves, and its tray's Properties size
// the bleed holes and the standpipe from the solve.

test("flood and drain: the tray's Properties size it, and a time run floods it", async ({
  page,
}) => {
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "Flood and drain (two Euroboxes)" }).press("Enter")
  const tree = page.getByRole("tree", { name: "Scene graph" })
  await expect(tree.getByRole("treeitem", { name: "Pump" })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("contentinfo", { name: "Status bar" })).toContainText("Solved")
  await page.getByText("Flood tray", { exact: true }).first().click()
  const sizing = page.getByRole("region", { name: "Flood and drain" })
  await expect(sizing).toBeVisible()
  // Some hundreds of L/h after the lift (floodAndDrain.test.ts checks the figures).
  await expect(sizing.getByText(/^\d{3} L\/h$/)).toBeVisible()
  await expect(sizing.getByText("120 mm", { exact: true })).toBeVisible()

  // The example's one-hour run: the tray floods to its standpipe, holds, and drains.
  // Every tool stays clear of the Properties panel beside a narrow schematic.
  const run = page.getByRole("button", { name: "Time run" })
  const edge = await page.getByRole("complementary", { name: "Properties" }).boundingBox()
  const tool = await run.boundingBox()
  expect((tool?.x ?? Infinity) + (tool?.width ?? 0)).toBeLessThanOrEqual(edge?.x ?? 0)
  await run.click()
  await page.getByRole("button", { name: "Run", exact: true }).click()
  const time = page.getByRole("slider", { name: "Time" })
  await expect(time).toBeVisible({ timeout: 20_000 })
  await time.focus()
  const point = page.getByRole("region", { name: "Operating point" })
  // A quarter of the way (15 min, 600 samples): the timer is about to stop the pump.
  for (let i = 0; i < 15; i++) await time.press("PageUp")
  await expect(time).toHaveAttribute("aria-valuenow", "150")
  await expect(point.getByText(/^1[23]\d(\.\d+)? mm$/)).toBeVisible()
  if (process.env.WATER_SHOT) {
    await page.keyboard.press("Escape")
    await tree.getByRole("treeitem", { name: "Pump" }).click()
    await page.screenshot({ path: process.env.WATER_SHOT })
    await tree.press("Escape")
    await page.getByText("Flood tray", { exact: true }).first().click()
  }
  // By the end of the hour the bleed holes have emptied it.
  await time.focus()
  await time.press("End")
  await expect(point.getByText("0 m", { exact: true })).toBeVisible()
})
