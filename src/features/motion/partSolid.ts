import type { Part, SceneDocument } from "@/core/schema"
import { assetBoxGeometry } from "@/features/viewport/parts/assetBoxGeometry"
import { assetCache } from "@/features/viewport/parts/assetCache"
import { solidOf, type Solid } from "./solid"

/** A part's loaded mesh; `boxed` when it has not loaded and its bounding box stands in. */
export function partSolid(
  doc: Pick<SceneDocument, "assets">,
  part: Part
): { solid: Solid | null; boxed: boolean } {
  const asset = Object.hasOwn(doc.assets, part.assetId) ? doc.assets[part.assetId] : undefined
  if (!asset) return { solid: null, boxed: false }
  const loaded = assetCache.getFor(asset)?.geometry
  return { solid: solidOf(loaded ?? assetBoxGeometry(asset)), boxed: !loaded }
}
