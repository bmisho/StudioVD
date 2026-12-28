import { readFileSync } from "node:fs"
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test"
import { installTauriMockScript, type E2EBackend } from "./tauriMock"
import { installCatalogMockScript } from "./tauriCatalogMock"
import { installProjectMockScript, type E2EProjectBackend } from "./tauriProjectMock"

/**
 * The webview never touches the network (CLAUDE.md §6): every test fails if the page, a
 * worker or a WebSocket reaches another origin. Vite's own HMR socket is same-origin.
 */
const offlineGuard = async (
  { context, baseURL }: { context: BrowserContext; baseURL: string | undefined },
  use: (value: undefined) => Promise<void>
) => {
  const origin = new URL(baseURL ?? "http://localhost:1420").origin
  const blocked: string[] = []
  await context.route(
    (url) => url.origin !== origin,
    (route) => {
      blocked.push(route.request().url())
      return route.abort("blockedbyclient")
    }
  )
  await context.routeWebSocket(
    (url) => url.origin.replace(/^ws/, "http") !== origin,
    (ws) => {
      blocked.push(ws.url())
      return ws.close()
    }
  )
  await use(undefined)
  expect(blocked, "the webview makes no network requests (CLAUDE.md §6)").toEqual([])
}

/** What the project mock holds before the app starts (`tauriProjectMock.ts` reads it). */
export interface E2ESeed {
  disk?: Record<string, string>
  recovery?: { token: string; title: string; scene: string }[]
  launch?: string
}

export const test = base.extend<{ offlineGuard: undefined; seed: E2ESeed | null }>({
  offlineGuard: [offlineGuard, { auto: true }],
  // Seeded before the first load, never by a reload: WebKit sometimes never finished loading
  // the app a second time while its 3D view started (CI, 2026-12-28).
  seed: [null, { option: true }],
  page: async ({ page, seed }, use) => {
    if (seed !== null)
      await page.addInitScript((json) => {
        try {
          sessionStorage.setItem("e2e-seed", json)
        } catch {
          // about:blank has no storage; the app's own page does
        }
      }, JSON.stringify(seed))
    await page.addInitScript(installTauriMockScript)
    await page.addInitScript(installProjectMockScript)
    await page.addInitScript(installCatalogMockScript)
    await page.goto("/")
    // includeHidden: a seeded recovery dialog hides the rest of the app from assistive tech.
    const menubar = page.getByRole("menubar", { name: "Main menu", includeHidden: true })
    await expect(menubar).toBeVisible()
    await use(page)
  },
})

export { expect }

export async function backendCalls(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __E2E__: E2EBackend }).__E2E__.calls)
}

/** A file from tests/fixtures, ready to hand to the mocked backend. */
export function fixtureFile(name: string, as = name): { name: string; base64: string } {
  const bytes = readFileSync(new URL(`../fixtures/${name}`, import.meta.url))
  return { name: as, base64: bytes.toString("base64") }
}

/** The next File › Import dialog returns these files. */
export async function queueImportPick(page: Page, files: { name: string; base64: string }[]) {
  await page.evaluate(
    (f) => (window as unknown as { __E2E__: E2EBackend }).__E2E__.queuePick(f),
    files
  )
}

export async function exportedFiles(page: Page) {
  return page.evaluate(() => (window as unknown as { __E2E__: E2EBackend }).__E2E__.exports())
}

export async function storedAssetIds(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __E2E__: E2EBackend }).__E2E__.assetIds())
}

/** Files dropped on the window (what Rust emits after registering them). */
export async function dropFiles(
  page: Page,
  files: { name: string; base64: string }[],
  skipped: string[] = []
) {
  await page.evaluate(
    ([f, s]) => (window as unknown as { __E2E__: E2EBackend }).__E2E__.drop(f, s),
    [files, skipped] as const
  )
}

/** `window` in the page, for `page.evaluate` callbacks that reach the mocked backend. */
export type E2EWindow = { __E2E__: E2EBackend & E2EProjectBackend }
