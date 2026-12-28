import { BoxGeometry, type Object3D } from "three"
import { afterEach, describe, expect, it, vi } from "vitest"
import { NO_VISUALS } from "@/core/bindings/visuals"
import { useSimVisualStore } from "@/features/bindings/simVisualStore"
import { demandRoot } from "@/test/demandRoot"
import { PartWater } from "./PartWater"

vi.mock("@/features/viewport/theme/sceneTokens", async () => {
  const { flatSceneTokens } = await import("@/test/demandRoot")
  return { readSceneTokens: flatSceneTokens }
})

// A 600 × 400 × 220 box standing on its origin, like the Eurobox generator's.
const part = new BoxGeometry(600, 220, 400).translate(0, 110, 0)
const water = (level: number) =>
  useSimVisualStore.getState().set({
    ...NO_VISUALS,
    water: { p: { level, area: 0.2109, height: 0.215 } },
  })

describe("water in a part (PLAN 17.6)", () => {
  afterEach(() => useSimVisualStore.getState().set(NO_VISUALS))

  it("rises with the tank's level and goes away, redrawing each time", async () => {
    const root = await demandRoot(<PartWater partId="p" geometry={part} />)
    const body = () => {
      const found: Object3D[] = []
      root.store.getState().scene.traverse((o) => {
        if ((o as { isMesh?: boolean }).isMesh) found.push(o)
      })
      return found[0]
    }
    expect(body()).toBeUndefined()
    expect(await root.framesRequested(() => water(0.05))).toBeGreaterThan(0)
    expect(body()?.scale.y).toBeCloseTo(50, 9)
    expect(body()?.position.y).toBeCloseTo(5 + 25, 9)
    expect(await root.framesRequested(() => water(0.1))).toBeGreaterThan(0)
    expect(body()?.scale.y).toBeCloseTo(100, 9)
    expect(await root.framesRequested(() => water(0))).toBeGreaterThan(0)
    expect(body()).toBeUndefined()
    await root.unmount()
  })
})
