import { expect, test } from "./fixtures"
import { waitForViewport } from "./viewportHelpers"

// Phase 24: with the power on, the circuit moves the parts; off, they stop being driven.

test("the servo arm example swings under its own program once the power is on", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await waitForViewport(page)
  const power = page.getByRole("button", { name: "Power On" })
  await expect(power).toHaveAttribute("aria-disabled", "true")
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "Servos move an arm" }).press("Enter")
  const tree = page.getByRole("tree", { name: "Scene graph" })
  await expect(tree.getByRole("treeitem", { name: /^Lower arm/ })).toBeVisible({ timeout: 30_000 })
  await expect(power).not.toHaveAttribute("aria-disabled", "true")

  // The hinge's angle is read in its Properties.
  await tree
    .getByRole("treeitem", { name: /^Revolute/ })
    .first()
    .click()
  await power.click()
  await expect(power).toHaveAttribute("aria-pressed", "true")
  const reading = page.getByRole("complementary", { name: "Properties" }).getByText(/^-?[\d.]+°$/)
  const angle = async () => Math.abs(parseFloat((await reading.first().textContent()) ?? "0"))
  await expect.poll(angle, { timeout: 30_000 }).toBeGreaterThan(20)
  await page.screenshot({ path: test.info().outputPath("power.png") })

  await page.getByRole("button", { name: "Test Mode" }).click()
  await expect(power).toHaveAttribute("aria-pressed", "false")
})
