import { useEffect, useMemo } from "react"
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GreaterDepth,
  LessEqualDepth,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from "three"
import type { PartId } from "@/core/schema"
import { noRaycast } from "@/features/viewport/picking/pickTarget"
import { useRedrawOnRemoval } from "@/features/viewport/renderer/useRedrawOnRemoval"
import { readSceneTokens, type SceneTokens } from "@/features/viewport/theme/sceneTokens"
import { OVERLAY } from "@/features/viewport/thumbnail/overlay"
import type { PrintRun } from "@/store/session/printStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { printMarks } from "./printMarks"
import { usePrintRun } from "./usePrintRun"

/** Strong where it is in sight, faint through the part: most of these faces look down. */
const material = (token: keyof SceneTokens, behind: boolean) =>
  new MeshBasicMaterial({
    color: readSceneTokens()[token],
    transparent: true,
    opacity: behind ? 0.2 : 0.75,
    side: DoubleSide,
    depthWrite: false,
    depthFunc: behind ? GreaterDepth : LessEqualDepth,
    polygonOffset: !behind,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    toneMapped: false,
  })

function Mark({ positions, token }: { positions: Float32Array; token: "support" | "clash" }) {
  const drawn = useMemo(() => {
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(positions, 3))
    return { geometry, materials: [material(token, false), material(token, true)] as const }
  }, [positions, token])
  useEffect(
    () => () => {
      drawn.geometry.dispose()
      for (const m of drawn.materials) m.dispose()
    },
    [drawn]
  )
  return drawn.materials.map((m, i) => (
    <mesh
      key={i}
      geometry={drawn.geometry}
      material={m}
      raycast={noRaycast}
      renderOrder={1}
      userData={OVERLAY}
    />
  ))
}

/** Which way up it is printed: an arrow standing on the part. */
function UpArrow({ run }: { run: PrintRun }) {
  const [size, tip] = [Math.max(...run.fit.sizeMm), run.arrowAt]
  const turn = useMemo(
    () => new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...run.upVector)),
    [run.upVector]
  )
  const look = useMemo(
    () => new MeshBasicMaterial({ color: readSceneTokens().highlight, toneMapped: false }),
    []
  )
  useEffect(() => () => look.dispose(), [look])
  const h = 0.2 * size
  return (
    <group position={tip} quaternion={turn} userData={OVERLAY}>
      <mesh position={[0, 0.4 * h, 0]} material={look} raycast={noRaycast} userData={OVERLAY}>
        <cylinderGeometry args={[0.05 * h, 0.05 * h, 0.6 * h, 12]} />
      </mesh>
      <mesh position={[0, 0.85 * h, 0]} material={look} raycast={noRaycast} userData={OVERLAY}>
        <coneGeometry args={[0.15 * h, 0.3 * h, 16]} />
      </mesh>
    </group>
  )
}

/**
 * A print check in 3D (PLAN 21.6), while its part is the one selected: amber faces need support,
 * red ones are too thin or holes too small, the arrow is the way up. Overlays in the part's group.
 */
export function PartPrintMarks({ partId }: { partId: PartId }) {
  const only = useSessionStore(
    ({ selection: [one, ...more], testMode }) =>
      !testMode && more.length === 0 && one?.kind === "part" && one.id === partId
  )
  const run = usePrintRun(only ? partId : null)
  useRedrawOnRemoval(run)
  if (!run) return null
  const found = printMarks.get(run)
  const marks = [
    { key: "support", token: "support", positions: found?.support },
    { key: "thin", token: "clash", positions: found?.thin },
    { key: "holes", token: "clash", positions: found?.holes },
  ] as const
  return (
    <>
      {marks.map(
        ({ key, token, positions }) =>
          positions &&
          positions.length > 0 && <Mark key={key} positions={positions} token={token} />
      )}
      <UpArrow run={run} />
    </>
  )
}
