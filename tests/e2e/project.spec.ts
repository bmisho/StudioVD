import type { Page } from "@playwright/test"
import { expect, fixtureFile, queueImportPick, test, type E2EWindow } from "./fixtures"
import { waitForViewport } from "./viewportHelpers"

// Callbacks passed to page.evaluate run in the page: they cannot call helpers from this file.
// PLAN 5.3-5.7 against the mocked backend (tauriProjectMock.ts): the webview's half of
// New/Open/Save, the close guard, recovery and launch files. Zip I/O is tested in Rust.

const windowDirty = (page: Page) =>
  page.evaluate(() => (window as unknown as E2EWindow).__E2E__.windowDirty())
const windowClosed = (page: Page) =>
  page.evaluate(() => (window as unknown as E2EWindow).__E2E__.windowClosed())
const autosave = (page: Page) =>
  page.evaluate(() => (window as unknown as E2EWindow).__E2E__.autosave())
const saved = (page: Page, name: string) =>
  page.evaluate((n) => (window as unknown as E2EWindow).__E2E__.savedScene(n), name)
const status = (page: Page) => page.getByRole("status").filter({ hasText: "Project" })

async function newGroup(page: Page) {
  await page.getByRole("menuitem", { name: "Edit" }).click()
  await page.getByRole("menuitem", { name: /^New Group/ }).click()
}

async function fileMenu(page: Page, item: RegExp) {
  await page.getByRole("menuitem", { name: "File" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

async function importSample(page: Page) {
  await queueImportPick(page, [fixtureFile("sample.glb")])
  await page.keyboard.press("Control+i")
  const dialog = page.getByRole("dialog", { name: "Import" })
  await dialog.getByRole("button", { name: "Import" }).click()
  await expect(page.getByText(/^Imported \d+ parts? from 1 file$/)).toBeVisible({ timeout: 30_000 })
  await expect(dialog).toBeHidden({ timeout: 15_000 }) // see import.spec.ts
}

/** An empty but valid scene.json (the current format, v4) named `name`. */
const emptyScene = (name: string) =>
  JSON.stringify({
    format: "studiovd",
    schemaVersion: 4,
    appVersion: "0.1.0",
    units: { length: "mm" },
    project: { name },
    ...Object.fromEntries(
      ["assets", "textures", "materials", "groups", "parts", "anchors", "mates", "couplings"].map(
        (k) => [k, {}]
      )
    ),
    schematic: { nodes: {}, edges: {}, blockDefs: {} },
    bindings: {},
    componentDefs: {},
    components: {},
    licenseTexts: {},
    connectors: {},
    simulation: { gravity: [0, -9.81, 0], maxIterations: 100, tolerance: 1e-9 },
  })

test.describe("projects", () => {
  test.describe.configure({ timeout: 60_000 })

  test("import, save, reopen: the same document comes back", async ({ page }) => {
    await waitForViewport(page)
    await importSample(page)
    await expect(status(page)).toContainText("Unsaved changes")
    await page.keyboard.press("Control+s") // untitled: Save As
    await expect(status(page)).toContainText("Saved")
    const first = await saved(page, "Untitled.stvd")
    expect(first).not.toBeNull()
    expect(
      await page.evaluate(() =>
        (window as unknown as E2EWindow).__E2E__.thumbnailBytes("Untitled.stvd")
      )
    ).toBeGreaterThan(0)

    await fileMenu(page, /^Close Project/)
    const tree = page.getByRole("tree", { name: "Scene graph" })
    await expect(tree.getByRole("treeitem")).toHaveCount(0)

    await page.evaluate(() => (window as unknown as E2EWindow).__E2E__.nextOpen("Untitled.stvd"))
    await page.keyboard.press("Control+o")
    await expect(tree.getByRole("treeitem").first()).toBeVisible()
    await expect(status(page)).toContainText("No changes")
    // Saving the reopened project again writes exactly the same scene.
    await page.evaluate(() => (window as unknown as E2EWindow).__E2E__.nextSaveAs("copy.stvd"))
    await page.keyboard.press("Control+Shift+s")
    await expect.poll(() => saved(page, "copy.stvd")).not.toBeNull()
    expect(JSON.parse((await saved(page, "copy.stvd")) ?? "")).toEqual(JSON.parse(first ?? ""))
  })

  test("closing with unsaved changes asks first", async ({ page }) => {
    await newGroup(page)
    await expect.poll(() => windowDirty(page)).toBe(true)
    await page.evaluate(() => (window as unknown as E2EWindow).__E2E__.requestClose())
    const prompt = page.getByRole("alertdialog", { name: "Save changes to Untitled?" })
    await expect(prompt).toBeVisible()
    await expect(prompt.getByRole("button", { name: "Save", exact: true })).toBeFocused()
    await prompt.getByRole("button", { name: "Cancel" }).click()
    expect(await windowClosed(page)).toBe(false)

    await page.evaluate(() => (window as unknown as E2EWindow).__E2E__.requestClose())
    await prompt.getByRole("button", { name: "Don't Save" }).click()
    await expect.poll(() => windowClosed(page)).toBe(true)
  })

  test("a prompt reopened while the last one fades out can still be clicked", async ({ page }) => {
    // Radix portals the overlay and the dialog separately. The overlay's fade (150 ms) ends
    // before the dialog's (200 ms); reopened in between, the overlay came back after the dialog
    // in the page and covered it at the same z-index: no button could be clicked (CI, 2026-12-28).
    await newGroup(page)
    await expect.poll(() => windowDirty(page)).toBe(true)
    await page.evaluate(() => (window as unknown as E2EWindow).__E2E__.requestClose())
    const prompt = page.getByRole("alertdialog", { name: "Save changes to Untitled?" })
    await expect(prompt).toBeVisible()
    // Widen that 50 ms window so the test hits it every time: at 1 s, one slow frame still ended
    // both fades at once (CI, 2026-12-28). Reopening cuts the long fade short.
    await page.addStyleTag({
      content:
        '[data-slot="dialog-content"][data-state="closed"] { animation-duration: 20s !important }',
    })
    const reopened = page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const overlay = () => document.querySelector('[data-slot="dialog-overlay"]')
          const content = () => document.querySelector('[data-slot="dialog-content"]')
          const observer = new MutationObserver(() => {
            if (content() === null) return resolve(false) // missed the window: both gone
            if (overlay() !== null) return
            observer.disconnect()
            ;(window as unknown as E2EWindow).__E2E__.requestClose()
            resolve(true)
          })
          observer.observe(document.body, { childList: true })
        })
    )
    await prompt.getByRole("button", { name: "Cancel" }).click()
    expect(await reopened).toBe(true)
    await expect(prompt).toBeVisible()
    await prompt.getByRole("button", { name: "Don't Save" }).click({ timeout: 5_000 })
    await expect.poll(() => windowClosed(page)).toBe(true)
  })

  test.describe(() => {
    test.use({ seed: { disk: { "bad.stvd": '{"format":"studiovd","schemaVersion":1}' } } })
    test("a damaged file is refused and the open project stays", async ({ page }) => {
      await newGroup(page)
      await page.evaluate(() => (window as unknown as E2EWindow).__E2E__.nextOpen("bad.stvd"))
      await page.keyboard.press("Control+o")
      await expect(page.getByText("Could not open bad.stvd")).toBeVisible()
      await expect(page.getByRole("tree", { name: "Scene graph" }).getByText("Group")).toBeVisible()
    })
  })

  test.describe(() => {
    test.use({
      seed: { recovery: [{ token: "r0", title: "Robot arm", scene: emptyScene("Robot arm") }] },
    })
    test("a crashed session's work is offered and restored as unsaved", async ({ page }) => {
      const dialog = page.getByRole("dialog", { name: "Recover unsaved work" })
      await expect(dialog.getByText("Robot arm")).toBeVisible()
      await dialog.getByRole("button", { name: "Restore" }).click()
      await expect(dialog).toBeHidden()
      await expect(status(page)).toContainText("Unsaved changes")
    })
  })

  test.describe(() => {
    test.use({
      seed: { disk: { "launched.stvd": emptyScene("Launched") }, launch: "launched.stvd" },
    })
    test("a .stvd from the command line or a second launch opens", async ({ page }) => {
      await expect(page.getByText("Launched")).toBeVisible()
      await expect(status(page)).toContainText("No changes")
    })
  })

  test("unsaved changes are autosaved, and undoing them removes the autosave", async ({ page }) => {
    await newGroup(page)
    await expect.poll(() => autosave(page), { timeout: 10_000 }).not.toBeNull()
    await expect(status(page)).toContainText("autosaved")
    await page.keyboard.press("Escape")
    await page.keyboard.press("Control+z")
    await expect.poll(() => autosave(page)).toBeNull()
    await expect(status(page)).toContainText("No changes")
  })
})
