import type { BufferGeometry } from "three"
import { unitInertia, type UnitInertia } from "@/core/geometry/inertia"
import type { AssetId } from "@/core/schema"
import { assetCache } from "./assetCache"

// Unit-density inertia of each loaded asset (PLAN 18.1), computed once per geometry object:
// a geometry released and loaded again is a new object, so the cache can never go stale.

const cache = new WeakMap<BufferGeometry, UnitInertia | null>()

/** The asset's inertia at unit density, or null while it is not loaded (or has no index). */
export function assetInertia(id: AssetId): UnitInertia | null {
  const geometry = assetCache.get(id)?.geometry
  if (!geometry) return null
  const known = cache.get(geometry)
  if (known !== undefined) return known
  const index = geometry.getIndex()
  const value = index ? unitInertia(geometry.getAttribute("position").array, index.array) : null
  cache.set(geometry, value)
  return value
}

/** The asset's vertices (part-local mm, packed xyz), or null while it is not loaded. */
export const assetPositions = (id: AssetId): ArrayLike<number> | null =>
  assetCache.get(id)?.geometry.getAttribute("position").array ?? null

let version = 0
assetCache.subscribe(() => {
  version++
})

/** Changes whenever an asset finishes loading (a mass summary may then become exact). */
export const assetLoadVersion = (): number => version
export const subscribeAssetLoads = (listener: () => void): (() => void) =>
  assetCache.subscribe(listener)
