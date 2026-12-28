import { useEffect, useSyncExternalStore } from "react"
import { Color, MeshBasicMaterial } from "three"
import type { GeometryAsset, Pose } from "@/core/schema"
import { assetBoxGeometry } from "@/features/viewport/parts/assetBoxGeometry"
import { assetCache } from "@/features/viewport/parts/assetCache"
import { noRaycast } from "@/features/viewport/picking/pickTarget"
import { useRedrawOnRemoval } from "@/features/viewport/renderer/useRedrawOnRemoval"
import { readSceneTokens } from "@/features/viewport/theme/sceneTokens"
import { OVERLAY } from "@/features/viewport/thumbnail/overlay"

/** A ghost; one of a fan of them; a part that collides, drawn over the part itself. */
export type GhostTone = "ghost" | "fan" | "clash"
const OPACITY: Readonly<Record<GhostTone, number>> = { ghost: 0.35, fan: 0.12, clash: 0.5 }

const materials = new Map<GhostTone, MeshBasicMaterial>()
/** See-through, depth-tested so the ghost sits among the parts it meets. */
function ghostMaterial(tone: GhostTone): MeshBasicMaterial {
  const made = materials.get(tone)
  if (made) return made
  const tokens = readSceneTokens()
  const material = new MeshBasicMaterial({
    color: new Color(tone === "clash" ? tokens.clash : tokens.highlight),
    transparent: true,
    opacity: OPACITY[tone],
    depthWrite: false,
    toneMapped: false,
    // A part that stands still has its red ghost exactly on it.
    ...(tone === "clash" && {
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  })
  materials.set(tone, material)
  return material
}

/**
 * An asset drawn see-through at `pose` (a part's ghost for the Mate tool, a component being
 * inserted): its mesh, or its box while the mesh loads; never picked, left out of bounds and
 * thumbnails like the other overlays.
 */
export function GhostAsset({
  asset,
  pose,
  tone = "ghost",
}: {
  asset: GeometryAsset
  pose: Pose
  tone?: GhostTone
}) {
  const loaded = useSyncExternalStore(assetCache.subscribe, () => assetCache.getFor(asset))
  // Asked here too (the cache loads each asset once): not left to the part's own view.
  useEffect(() => assetCache.request(asset.id), [asset.id])
  useRedrawOnRemoval()
  // The shared box (cached per asset, like the part's own) until the mesh is in.
  const geometry = loaded?.geometry ?? assetBoxGeometry(asset)
  return (
    <mesh
      geometry={geometry}
      material={ghostMaterial(tone)}
      position={pose.positionMm}
      quaternion={pose.quaternion}
      raycast={noRaycast}
      userData={OVERLAY}
    />
  )
}
