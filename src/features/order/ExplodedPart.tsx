import { add } from "@/core/math/vec3"
import type { PartId, Vec3 } from "@/core/schema"
import { PartHighlight } from "@/features/viewport/highlight/PartHighlight"
import { edgeLineMaterial } from "@/features/viewport/materials/materialCache"
import { useAssetDisplay } from "@/features/viewport/parts/useAssetDisplay"
import { usePartMaterial } from "@/features/viewport/parts/usePartMaterial"
import { noRaycast } from "@/features/viewport/picking/pickTarget"
import type { GeometryAsset, Part } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"

interface Props {
  id: PartId
  offset: Vec3
  moving: boolean
}

/** One part away from where it belongs, looking as it does there. It cannot be picked. */
export function ExplodedPart({ id, offset, moving }: Props) {
  const part = useDocumentStore((s) => s.doc.parts[id])
  const asset = useDocumentStore((s) => (part ? s.doc.assets[part.assetId] : undefined))
  return part && asset ? <Drawn part={part} asset={asset} offset={offset} moving={moving} /> : null
}

function Drawn({
  part,
  asset,
  offset,
  moving,
}: Omit<Props, "id"> & { part: Part; asset: GeometryAsset }) {
  const mode = useSessionStore((s) => s.displayMode)
  const { geometry, slots, edges, edgeless } = useAssetDisplay(asset, mode !== "shaded")
  const material = usePartMaterial(part, slots, mode)
  return (
    <group position={add(part.pose.positionMm, offset)} quaternion={part.pose.quaternion}>
      <mesh
        geometry={geometry}
        material={material}
        visible={mode !== "wireframe" || edgeless}
        raycast={noRaycast}
      />
      {edges && <lineSegments geometry={edges} material={edgeLineMaterial()} raycast={noRaycast} />}
      <PartHighlight geometry={geometry} state={moving ? "selected" : "none"} />
    </group>
  )
}
