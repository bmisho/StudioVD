import type { Locator, Page } from "@playwright/test"

// Building a schematic with the mouse, as a person does.

export async function addBlock(page: Page, name: string) {
  await page.getByRole("button", { name: "Add block" }).click()
  await page.getByRole("textbox", { name: "Search blocks" }).fill(name)
  await page
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .first()
    .click()
}

export const block = (page: Page, label: string) =>
  page.locator(".react-flow__node").filter({ hasText: label })
export const port = (page: Page, label: string, key: string) =>
  block(page, label).locator(`[data-port="${key}"]`)

export async function wire(page: Page, from: Locator, to: Locator) {
  const [a, b] = [await from.boundingBox(), await to.boundingBox()]
  if (!a || !b) throw new Error("port not on screen")
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
  await page.mouse.up()
}
