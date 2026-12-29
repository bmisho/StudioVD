import { readFileSync } from "node:fs"
import { expect, test } from "./fixtures"
import type { E2EBackend } from "./tauriMock"
import { waitForViewport } from "./viewportHelpers"

// Phase 25: a compiled program loaded into a board runs with the power on.

const HEX = readFileSync(
  new URL("../../src/core/sim/firmware/samples/servoKnob.hex", import.meta.url),
  "utf8"
)

test("a compiled program reads the knob, turns the arm and speaks on its serial port", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await waitForViewport(page)
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "An Arduino program turns a servo" }).press("Enter")
  const tree = page.getByRole("tree", { name: "Scene graph" })
  await expect(tree.getByRole("treeitem", { name: /^Arm/ })).toBeVisible({ timeout: 30_000 })

  const properties = page.getByRole("complementary", { name: "Properties" })
  await page.locator(".react-flow__node").filter({ hasText: "Arduino Uno" }).first().click()
  await expect(properties.getByText("servoKnob.hex")).toBeVisible()
  await expect(properties.getByRole("button", { name: "D2", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  )

  // The same program again, through the file dialog.
  await page.evaluate(
    (text) =>
      (window as unknown as { __E2E__: E2EBackend }).__E2E__.queueFirmware({
        name: "mine.ino.hex",
        text,
      }),
    HEX
  )
  await properties.getByRole("button", { name: "Replace…" }).click()
  await expect(properties.getByText("mine.ino.hex")).toBeVisible()

  const power = page.getByRole("button", { name: "Power On" })
  await power.click()
  await expect(power).toHaveAttribute("aria-pressed", "true")
  const serial = properties.locator("pre", { hasText: "knob" })
  await expect(serial).toContainText(/knob 76\d/, { timeout: 30_000 })
  await page.screenshot({ path: test.info().outputPath("firmware.png") })

  await tree
    .getByRole("treeitem", { name: /^Revolute/ })
    .first()
    .click()
  const reading = properties.getByText(/^-?[\d.]+°$/).first()
  const angle = async () => Math.abs(parseFloat((await reading.textContent()) ?? "0"))
  await expect.poll(angle, { timeout: 30_000 }).toBeGreaterThan(15)
})

test("a stepper turns the turntable with its program's steps (Phase 26)", async ({ page }) => {
  test.setTimeout(120_000)
  await waitForViewport(page)
  await page.getByRole("menuitem", { name: "Help" }).click()
  await page.getByRole("menuitem", { name: "Examples" }).click()
  await page.getByRole("menuitem", { name: "A stepper turns a turntable" }).press("Enter")
  const tree = page.getByRole("tree", { name: "Scene graph" })
  await expect(tree.getByRole("treeitem", { name: /^Table/ })).toBeVisible({ timeout: 30_000 })
  await tree
    .getByRole("treeitem", { name: /^Revolute/ })
    .first()
    .click()
  await page.getByRole("button", { name: "Power On" }).click()
  const properties = page.getByRole("complementary", { name: "Properties" })
  const reading = properties.getByText(/^-?[\d.]+°$/).first()
  const angle = async () => Math.abs(parseFloat((await reading.textContent()) ?? "0"))
  await expect.poll(angle, { timeout: 30_000, intervals: [50] }).toBeGreaterThan(90)
  await page.screenshot({ path: test.info().outputPath("stepper.png") })
})
