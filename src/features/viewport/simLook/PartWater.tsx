import { useEffect, useMemo } from "react"
import { MeshBasicMaterial, type BufferGeometry } from "three"
import { useThree } from "@react-three/fiber"
import { waterBox } from "@/core/bindings/water"
import { useSimVisualStore } from "@/features/bindings/simVisualStore"
import { noRaycast } from "../picking/pickTarget"
import { useRedrawOnRemoval } from "../renderer/useRedrawOnRemoval"
import { readSceneTokens } from "../theme/sceneTokens"
import { OVERLAY } from "../thumbnail/overlay"

/**
 * Water inside a part linked to an open tank (PLAN 17.6): a translucent body from the floor
 * to the tank's level, rising with a time run. An overlay like the sim look: never picked,
 * left out of bounds, thumbnails and exports.
 */
export function PartWater({ partId, geometry }: { partId: string; geometry: BufferGeometry }) {
  const fill = useSimVisualStore((s) => s.water[partId])
  const invalidate = useThree((s) => s.invalidate)
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        color: readSceneTokens().water,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  )
  useEffect(() => () => material.dispose(), [material])
  const box = useMemo(() => {
    if (!fill) return undefined
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const b = geometry.boundingBox
    return b ? waterBox({ min: b.min.toArray(), max: b.max.toArray() }, fill) : undefined
  }, [fill, geometry])
  useRedrawOnRemoval(box === undefined)
  useEffect(() => invalidate(), [box, invalidate])
  if (!box) return null
  const size = [0, 1, 2].map((i) => (box.max[i] ?? 0) - (box.min[i] ?? 0)) as [
    number,
    number,
    number,
  ]
  const centre = [0, 1, 2].map((i) => ((box.max[i] ?? 0) + (box.min[i] ?? 0)) / 2) as [
    number,
    number,
    number,
  ]
  return (
    <mesh
      position={centre}
      scale={size}
      material={material}
      raycast={noRaycast}
      renderOrder={1}
      userData={OVERLAY}
    >
      <boxGeometry />
    </mesh>
  )
}
