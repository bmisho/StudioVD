import type { Locator, Page } from "@playwright/test"
import { expect, test } from "./fixtures"

// Phase 17.8: the chip maker, driven like a user would.

const block = (page: Page, label: string) =>
  page.locator(".react-flow__node").filter({ hasText: label })
const port = (page: Page, label: string, key: string) =>
  block(page, label).locator(`[data-port="${key}"]`)

async function addBlock(page: Page, name: string) {
  await page.getByRole("button", { name: "Add block" }).click()
  await page.getByRole("textbox", { name: "Search blocks" }).fill(name)
  await page.getByRole("listitem").filter({ hasText: name }).first().click()
}

async function wire(page: Page, from: Locator, to: Locator) {
  const [a, b] = [await from.boundingBox(), await to.boundingBox()]
  if (!a || !b) throw new Error("port not on screen")
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
  await page.mouse.up()
}

const pick = async (page: Page, box: Locator, option: string) => {
  await box.click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.getByRole("button", { name: "Maximize Schematic" }).click()
  await expect(page.getByTestId("schematic-editor")).toBeVisible()
})

test("makes a chip that drives its output, warns, and keeps its wires through a rename", async ({
  page,
}) => {
  await page.getByRole("button", { name: "New chip…" }).click()
  const dialog = page.getByRole("dialog", { name: "New chip" })
  await dialog.getByRole("textbox", { name: "Chip name" }).fill("Driver")
  await dialog.getByRole("textbox", { name: "Behaviour" }).fill("OUT = IN +")
  await expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled()
  await dialog.getByRole("textbox", { name: "Behaviour" }).fill("OUT = !IN")
  await dialog.getByRole("button", { name: "Create" }).click()
  await expect(dialog).toBeHidden()

  // 9 V on a 4.5 to 5.5 V supply: the output follows it, and the block says it is too much.
  await addBlock(page, "Battery")
  await addBlock(page, "Ground")
  await wire(page, port(page, "Battery 1", "pos"), port(page, "Driver 1", "VCC"))
  await wire(page, port(page, "Battery 1", "neg"), port(page, "Ground 1", "gnd"))
  await wire(page, port(page, "Ground 1", "gnd"), port(page, "Driver 1", "GND"))
  await expect(page.locator(".react-flow__edge")).toHaveCount(3)
  await block(page, "Driver 1").click({ position: { x: 20, y: 12 } })
  const props = page.getByRole("complementary", { name: "Properties" })
  await expect(props).toContainText("OUT8.995 V")
  const findings = page.getByRole("list", { name: "Findings" })
  const results = page.getByRole("button", { name: "Results" })
  await results.click()
  await expect(findings).toContainText("Driver 1 VCC is at 8.995 V, over its 5.5 V")
  await page.keyboard.press("Escape")
  await expect(findings).toBeHidden()

  await props.getByRole("button", { name: "Edit chip…" }).click()
  const edit = page.getByRole("dialog", { name: "Edit chip" })
  const vcc = edit.getByRole("group", { name: "Pin VCC" })
  await vcc.getByRole("textbox", { name: "Max (V)" }).fill("12")
  await vcc.getByRole("textbox", { name: "Pin name" }).fill("VDD")
  await edit.getByRole("button", { name: "Apply" }).click()
  await expect(edit).toBeHidden()
  await expect(port(page, "Driver 1", "VDD")).toBeVisible()
  await expect(page.locator(".react-flow__edge")).toHaveCount(3)
  await expect(props).toContainText("VDD8.995 V")
  await expect(page.getByRole("contentinfo")).not.toContainText("warnings")
})

test("a state machine and a template make the program; a cancelled chip leaves nothing", async ({
  page,
}) => {
  await page.getByRole("button", { name: "New chip…" }).click()
  const dialog = page.getByRole("dialog", { name: "New chip" })
  const does = dialog.getByRole("combobox", { name: "What it does" })
  await pick(page, does, "On-delay timer")
  await dialog.getByText("The program this makes").click()
  await expect(dialog.locator("pre")).toContainText("prev(t_on, 0) + dt")

  await pick(page, does, "State machine")
  const first = dialog.getByRole("group", { name: "Transition 1" })
  await first.getByRole("textbox", { name: "Condition" }).fill("IN &&")
  await first.getByRole("textbox", { name: "Condition" }).press("Enter")
  await expect(dialog.getByRole("alert")).toContainText("Off to On")
  await first.getByRole("textbox", { name: "Condition" }).fill("IN")
  await first.getByRole("textbox", { name: "after (s)" }).fill("500m")
  await first.getByRole("textbox", { name: "after (s)" }).press("Enter")
  await expect(dialog.getByRole("alert")).toBeHidden()

  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator(".react-flow__node")).toHaveCount(0)
})
