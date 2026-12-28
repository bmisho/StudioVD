import { expect, test } from "./fixtures"
import { waitForViewport } from "./viewportHelpers"

// Phase 22: the order an assembly goes together in, shown apart in 3D.

test("the pedal's order of assembly: a list, taken apart in 3D and put back", async ({ page }) => {
  test.setTimeout(120_000)
  await waitForViewport(page)
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "Guitar pedal" }).press("Enter")
  const tree = page.getByRole("tree", { name: "Scene graph" })
  // The cables come last: from then on the example stands still.
  await expect(tree.getByRole("treeitem", { name: /^Connectors/ })).toBeVisible({ timeout: 30_000 })
  const order = page
    .getByRole("complementary", { name: "Properties" })
    .getByRole("region", { name: "Order of assembly" })
  await order.getByRole("button", { name: "Work it out" }).click()
  const steps = order.getByRole("list", { name: "Steps" })
  await expect(steps).toBeVisible({ timeout: 60_000 })
  await expect(order.getByText("Start with Box.")).toBeVisible()
  const texts = await steps.getByRole("button").allInnerTexts()
  const at = (what: string) => texts.findIndex((t) => t.includes(what))
  // What is inside goes in before the lid; the knobs go onto the pots' shafts.
  expect(at("Circuit board")).toBeGreaterThanOrEqual(0)
  expect(at("Circuit board")).toBeLessThan(at("Lid"))
  expect(at("Gain pot")).toBeLessThan(at("Gain knob"))
  await expect(order.getByRole("list", { name: "Held in place" })).toHaveCount(0)

  const slider = order.getByRole("slider")
  await slider.press("End")
  await expect(slider).toHaveAttribute("aria-valuenow", "100")
  await page.screenshot({ path: test.info().outputPath("exploded.png") })
  await steps.getByRole("button", { name: /Lid/ }).click()
  await expect(order.getByText(/^Step \d+$/)).toBeVisible()
  await page.screenshot({ path: test.info().outputPath("step.png") })
  await order.getByRole("button", { name: "Back", exact: true }).click()
  await expect(slider).toHaveAttribute("aria-valuenow", "0")
  // Selecting a part puts the section away.
  await tree.getByRole("treeitem", { name: /^Lid/ }).click()
  await expect(order).toHaveCount(0)
})
