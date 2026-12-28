import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { waitForViewport } from "./viewportHelpers"

// Phase 20: a hinge taken through a range, and a schematic wire run through a cable.

const tree = (page: Page) => page.getByRole("tree", { name: "Scene graph" })
const properties = (page: Page) => page.getByRole("complementary", { name: "Properties" })

async function openExample(page: Page, name: string, item: RegExp) {
  await waitForViewport(page)
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name }).press("Enter")
  await expect(tree(page).getByRole("treeitem", { name: item }).first()).toBeVisible({
    timeout: 30_000,
  })
}

test("a lid's hinge: what it hits, shown in 3D, and the free range as its limits", async ({
  page,
}) => {
  test.setTimeout(90_000)
  await openExample(page, "Hinge dims an LED", /^Lid/)
  await tree(page)
    .getByRole("treeitem", { name: /^Mates/ })
    .click()
  await page.keyboard.press("ArrowRight")
  await tree(page)
    .getByRole("treeitem", { name: /^Revolute/ })
    .click()
  const check = properties(page).getByRole("region", { name: "Check motion" })
  // Past closed: the lid goes into the base.
  const to = check.getByRole("textbox", { name: "To (°)" })
  await to.fill("30")
  await to.press("Enter")
  await check.getByRole("button", { name: "Check", exact: true }).click()
  await expect(
    check.getByText(/^Moves freely from -90\.0° to 0\.\d°, then collides\.$/)
  ).toBeVisible({ timeout: 30_000 })
  const pose = (id: string) =>
    page.evaluate((i) => window.__STUDIOVD_VIEWPORT__?.partPose(i) ?? null, id)
  const parts = await page.evaluate(() => window.__STUDIOVD_VIEWPORT__?.parts() ?? [])
  const lid = parts.find((p) => p.name === "Lid")?.id ?? ""
  const before = await pose(lid)
  await check.getByRole("button", { name: /^Base hits Lid/ }).click()
  await expect(check.getByText(/^[1-3]\d\.0°$/)).toBeVisible()
  expect(await pose(lid)).toEqual(before) // ghosts only
  await page
    .getByTestId("viewport-canvas")
    .screenshot({ path: test.info().outputPath("motion.png") })
  await check.getByRole("button", { name: "Use the free range as limits" }).click()
  const max = properties(page).getByRole("textbox", { name: "Maximum (°)" })
  await expect(max).toHaveValue(/^0(\.\d)?$/)
})

test("a cable that carries a schematic wire has a resistance the circuit feels", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await openExample(page, "Guitar pedal", /^Connectors/)
  await expect(page.getByRole("contentinfo", { name: "Status bar" })).toContainText("Solved")
  await tree(page)
    .getByRole("treeitem", { name: /^Connectors/ })
    .click()
  await page.keyboard.press("ArrowRight")
  await tree(page).getByRole("treeitem", { name: "Battery +" }).click()
  const panel = properties(page)
  const bends = panel.getByRole("region", { name: "Bends" })
  await expect(bends.getByRole("status")).toContainText("has to bend to")
  await bends.getByRole("button", { name: "Set a length that fits" }).click()
  await expect(bends.getByRole("status")).toHaveText("It can lie here without a tighter bend.")
  const carries = panel.getByRole("region", { name: "Carries" })
  await carries.getByRole("combobox", { name: "Schematic wire" }).click()
  await page
    .getByRole("option", { name: /^Battery/ })
    .first()
    .click()
  await expect(carries.getByText("Voltage lost")).toBeVisible()
  await expect(carries.getByText(/^[\d.]+ [mµn]V$/)).toBeVisible()
  // Off the select (it takes typed keys, as a text field does) before the shortcut.
  await panel.getByRole("heading", { name: "Cable" }).click()
  await page.keyboard.press("Control+z")
  await expect(carries.getByText("Voltage lost")).toBeHidden()
})
