// @vitest-environment node
import { BoxGeometry, type BufferGeometry } from "three"
import { describe, expect, it, vi } from "vitest"
import { clearOfParts } from "@/core/connectors/cableClearance"
import type { AssetId, PartId, SceneDocument, Vec3 } from "@/core/schema"
import { cableClearScope, type CableClearScope } from "./cableClearScope"
import { partObstacles } from "./partObstacles"

// Meshes "loaded" per asset id: a part whose asset is missing here is still drawn as its box.
const loaded = vi.hoisted(() => new Map<string, unknown>())
vi.mock("./assetCache", () => ({
  assetCache: { getFor: (a: { id: string }) => loaded.get(a.id) },
}))

const cube = (side: number): BufferGeometry => new BoxGeometry(side, side, side)
const [A, B, C] = ["a", "b", "c"].map((c) => c.repeat(64) as AssetId) as [AssetId, AssetId, AssetId]
loaded.set(A, { geometry: cube(40) })
loaded.set(B, { geometry: cube(10) })

type Parts = SceneDocument["parts"]
const part = (id: string, assetId: AssetId, at: Vec3, visible = true) => ({
  id: id as PartId,
  assetId,
  visible,
  pose: { positionMm: at, quaternion: [0, 0, 0, 1] },
})
const scene = (...list: ReturnType<typeof part>[]): Parts =>
  Object.fromEntries(list.map((p) => [p.id, p])) as unknown as Parts
const assets = Object.fromEntries(
  [A, B, C].map((id) => [id, { id }])
) as unknown as SceneDocument["assets"]
const obstaclesOf = (parts: Parts) => partObstacles({ parts, assets })

// A straight cable through the big cube at the origin, its ends pinned.
const laid: Vec3[] = Array.from({ length: 41 }, (_, i) => [-100 + 5 * i, 0, 3])
const fixed = (i: number) => i === 0 || i === laid.length - 1
const draw = (s: CableClearScope) => clearOfParts(laid, 1, fixed, s.clear)

const start = scene(part("big", A, [0, 0, 0]), part("far", B, [1000, 0, 0]))
const first = () => {
  const s = cableClearScope(undefined, "cable", obstaclesOf(start))
  draw(s)
  return s
}

describe("cable clearance scope", () => {
  it("keeps the cable as drawn when a part away from it moves, hides or loads", () => {
    const s = first()
    const elsewhere = [
      scene(part("big", A, [0, 0, 0]), part("far", B, [900, 50, 0])),
      scene(part("big", A, [0, 0, 0]), part("far", B, [1000, 0, 0], false)),
      scene(part("big", A, [0, 0, 0]), part("far", B, [1000, 0, 0]), part("c", C, [0, 0, 0])),
    ]
    for (const parts of elsewhere) {
      const next = obstaclesOf(parts)
      expect(cableClearScope(s, "cable", next)).toBe(s)
      // And what it would draw from scratch is what it drew.
      expect(draw(cableClearScope(undefined, "x", next))).toEqual(draw(s))
    }
  })

  it("rebuilds when a part it meets moves or hides", () => {
    const s = first()
    for (const parts of [
      scene(part("big", A, [0, 5, 0]), part("far", B, [1000, 0, 0])),
      scene(part("big", A, [0, 0, 0], false), part("far", B, [1000, 0, 0])),
    ])
      expect(cableClearScope(s, "cable", obstaclesOf(parts)).signature).not.toBe(s.signature)
  })

  it("rebuilds when a part moves into its reach, or a mesh in its reach loads", () => {
    const s = first()
    const into = scene(part("big", A, [0, 0, 0]), part("far", B, [60, 0, 0]))
    expect(cableClearScope(s, "cable", obstaclesOf(into)).signature).not.toBe(s.signature)
    const box = scene(
      part("big", A, [0, 0, 0]),
      part("far", B, [1000, 0, 0]),
      part("c", C, [60, 0, 0])
    )
    const t = cableClearScope(s, "cable", obstaclesOf(box)) // C not loaded: drawn as a box
    expect(t).toBe(s)
    loaded.set(C, { geometry: cube(10) })
    try {
      expect(cableClearScope(t, "cable", obstaclesOf(box)).signature).not.toBe(s.signature)
    } finally {
      loaded.delete(C)
    }
  })

  it("rebuilds when the cable itself changes", () => {
    const s = first()
    const next = cableClearScope(s, "cable moved", obstaclesOf(start))
    expect(next.signature).not.toBe(s.signature)
    expect(next.base).toBe("cable moved")
  })

  it("still pushes the cable out of the part it passes through", () => {
    const points = draw(first())
    const inside = points.filter(([x]) => Math.abs(x) < 19)
    expect(inside.length).toBeGreaterThan(0)
    for (const [, y, z] of inside) expect(Math.max(Math.abs(y), Math.abs(z))).toBeGreaterThan(21)
  })
})
