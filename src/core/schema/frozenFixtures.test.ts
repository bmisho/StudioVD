import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { openSceneBytes, serializeScene } from "./openScene"

const fixture = (name: string) =>
  readFileSync(resolve(process.cwd(), "src/core/schema/testing/fixtures", name))

/**
 * Files earlier builds saved, kept byte for byte (CLAUDE.md §4: a changed meaning needs a
 * migration and a frozen fixture). They must keep opening as the same document.
 */
describe("frozen scene.json fixtures", () => {
  it("opens a Phase 5 file (v1, gated collections empty) as v4 with no connectors", () => {
    const bytes = fixture("phase5-v1.scene.json")
    const opened = openSceneBytes(new Uint8Array(bytes), "0.1.0")
    if (!opened.ok) throw new Error(JSON.stringify(opened.problems))
    expect(opened.fromVersion).toBe(1)
    const v1 = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>
    expect(opened.document).toEqual({ ...v1, schemaVersion: 4, connectors: {} })
    // Saved, it is a current file that opens unchanged.
    const saved = serializeScene(opened.document, "0.1.0")
    if (!saved.ok) throw new Error("not saved")
    const again = openSceneBytes(new TextEncoder().encode(saved.json), "0.1.0")
    expect(again.ok && again.fromVersion).toBe(4)
    expect(again.ok && again.document).toEqual(opened.document)
  })

  it("opens a Phase 9 file (v2: a belt, a tube and a spring) as v4, unchanged", () => {
    const bytes = fixture("phase9-v2.scene.json")
    const opened = openSceneBytes(new Uint8Array(bytes), "0.1.0")
    if (!opened.ok) throw new Error(JSON.stringify(opened.problems))
    expect(opened.fromVersion).toBe(2)
    const v2 = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>
    expect(opened.document).toEqual({ ...v2, schemaVersion: 4 })
    const saved = serializeScene(opened.document, "0.1.0")
    if (!saved.ok) throw new Error("not saved")
    const again = openSceneBytes(new TextEncoder().encode(saved.json), "0.1.0")
    expect(again.ok && again.document).toEqual(opened.document)
  })

  it("opens a 0.2.2 file (v3: a cable and a black box) as v4, unchanged", () => {
    const bytes = fixture("phase17-v3.scene.json")
    const opened = openSceneBytes(new Uint8Array(bytes), "0.1.0")
    if (!opened.ok) throw new Error(JSON.stringify(opened.problems))
    expect(opened.fromVersion).toBe(3)
    const v3 = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>
    expect(opened.document).toEqual({ ...v3, schemaVersion: 4 })
  })

  it("opens a Phase 16 file (v3, saved by 0.2.2) as v4, unchanged and without BOM records", () => {
    const bytes = fixture("phase16-v3.scene.json")
    const opened = openSceneBytes(new Uint8Array(bytes), "0.2.2")
    if (!opened.ok) throw new Error(JSON.stringify(opened.problems))
    expect(opened.fromVersion).toBe(3)
    const v3 = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>
    expect(opened.document).toEqual({ ...v3, schemaVersion: 4 })
    expect(Object.values(opened.document.parts).some((p) => p.bom)).toBe(false)
    const saved = serializeScene(opened.document, "0.2.2")
    if (!saved.ok) throw new Error("not saved")
    const again = openSceneBytes(new TextEncoder().encode(saved.json), "0.2.2")
    expect(again.ok && again.document).toEqual(opened.document)
  })
})
