// Test helper (not app code): plates drawn face by face, prepared exactly as an import is.
import { BodyBuilder } from "@/core/generators/mesh/builder"
import { extrude } from "@/core/generators/mesh/prism"
import type { Outline } from "@/core/generators/mesh/outline"
import { decodeGlb } from "@/core/geometry/glbRead"
import { prepareAsset } from "@/core/geometry/prepareAsset"

/** A plate of `outer` with `holes` through it, from y = 0 up to `heightMm` (then recentred). */
export async function plate(outer: Outline, holes: readonly Outline[], heightMm: number) {
  const b = new BodyBuilder()
  extrude(b, outer, holes, 0, heightMm)
  const asset = await prepareAsset({ name: "Plate", ...b.build() }, { mmPerUnit: 1, upAxis: "y" })
  if (!asset) throw new Error("no triangles")
  return decodeGlb(asset.glb)
}
