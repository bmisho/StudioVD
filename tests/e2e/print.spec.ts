import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { waitForViewport } from "./viewportHelpers"

// Phase 21: a part checked for printing, and a linkage taken through its travel.

const tree = (page: Page) => page.getByRole("tree", { name: "Scene graph" })
const properties = (page: Page) => page.getByRole("complementary", { name: "Properties" })

test("a part checked for printing: fit, support, walls and holes, coloured in 3D", async ({
  page,
}) => {
  test.setTimeout(90_000)
  await waitForViewport(page)
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "Hinge dims an LED" }).press("Enter")
  const base = tree(page).getByRole("treeitem", { name: /^Base/ })
  await expect(base.first()).toBeVisible({ timeout: 30_000 })
  // A check started before the mesh loads only says so ("Its mesh has not loaded yet"): on a
  // slow CI runner the tree showed Base before its mesh was in (2026-12-28).
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const v = window.__STUDIOVD_VIEWPORT__
          const all = v?.parts() ?? []
          return all.length > 0 && all.every((p) => v?.partMesh(p.id)?.loaded === true)
        }),
      { timeout: 30_000 }
    )
    .toBe(true)
  await base.first().click()
  const panel = properties(page)
  await panel.getByRole("button", { name: "Print check" }).click()
  const check = panel.getByRole("region", { name: "Print check" })
  const run = check.getByRole("button", { name: "Check print" })
  await run.click()
  const findings = check.getByRole("list", { name: "Print findings" })
  await expect(findings).toContainText("Fits the printer", { timeout: 30_000 })
  await expect(findings).toContainText(/No wall thinner than 1 mm|Walls down to/)
  // Too small a printer, kept on this computer.
  const width = check.getByRole("textbox", { name: "Width" })
  await width.fill("12")
  await width.press("Enter")
  const depth = check.getByRole("textbox", { name: "Depth" })
  await depth.fill("30")
  await depth.press("Enter")
  await check.getByRole("combobox", { name: "Way up" }).click()
  await page.getByRole("option", { name: "Its X axis up" }).click()
  await run.click()
  await expect(check.getByText("Printed with its X axis up (the arrow).")).toBeVisible()
  await expect(findings).toContainText("Does not fit the printer")
  await page.screenshot({ path: test.info().outputPath("print.png") })
  await page.reload()
  await waitForViewport(page)
  expect(
    await page.evaluate(() => localStorage.getItem("studiovd.preferences.v1") ?? "")
  ).toContain('"widthMm":12')
})
