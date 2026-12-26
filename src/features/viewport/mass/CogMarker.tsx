import { useEffect, useMemo } from "react"
import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial, MeshBasicMaterial } from "three"
import type { MassSummary } from "@/core/physics/massSummary"
import type { Support } from "@/core/physics/supportPolygon"
import { useMassSummary, useMassTarget, useSupport } from "@/features/assembly/useMassSummary"
import { useMassViewStore } from "@/store/session/massViewStore"
import { noRaycast } from "../picking/pickTarget"
import { useRedrawOnRemoval } from "../renderer/useRedrawOnRemoval"
import { readSceneTokens } from "../theme/sceneTokens"
import { OVERLAY } from "../thumbnail/overlay"

// Seen through the parts (the CoG is usually inside one): no depth test, drawn last.
const look = { toneMapped: false, transparent: true, depthTest: false, depthWrite: false }
let shared: {
  ball: MeshBasicMaterial
  outline: LineBasicMaterial
  axes: LineBasicMaterial
} | null = null
const materials = () => {
  const t = readSceneTokens()
  shared ??= {
    ball: new MeshBasicMaterial({ color: t.highlight, ...look }),
    outline: new LineBasicMaterial({ color: t.highlight, ...look }),
    axes: new LineBasicMaterial({ vertexColors: true, ...look }),
  }
  return shared
}

/** The support polygon as a closed loop on the ground. */
function outlineGeometry(support: Support | null): BufferGeometry {
  const points = (support?.hull ?? []).flatMap(([x, z]) => [x, 0, z])
  const geometry = new BufferGeometry()
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3))
  return geometry
}

/** Radius of gyration about each principal axis, mm: √(I/m). */
const gyration = (s: MassSummary) =>
  s.principal.values.map((v) => Math.sqrt(Math.max(v, 0) / Math.max(s.massKg, 1e-12)))

/** Three principal axes through the CoG, each ±2k long (at least 10 mm), coloured x, y, z. */
function axesGeometry(s: MassSummary): BufferGeometry {
  const k = gyration(s)
  const t = readSceneTokens()
  const colours = [t.axisX, t.axisY, t.axisZ]
  const positions: number[] = []
  const rgb: number[] = []
  s.principal.vectors.forEach((v, i) => {
    const l = Math.max(2 * (k[i] ?? 0), 10)
    const { r, g, b } = new Color(colours[i] ?? t.highlight) // linear, as vertex colours are
    for (const sign of [-1, 1]) {
      positions.push(
        s.cogMm[0] + sign * l * v[0],
        s.cogMm[1] + sign * l * v[1],
        s.cogMm[2] + sign * l * v[2]
      )
      rgb.push(r, g, b)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(rgb), 3))
  return geometry
}

/**
 * The centre of gravity of the parts the inspector's Mass properties are about, with its
 * principal axes (PLAN 18.2). An overlay: never picked, never in bounds, thumbnails or exports.
 */
export function CogMarker() {
  const show = useMassViewStore((s) => s.showCog)
  useRedrawOnRemoval(show)
  return show ? <Marker /> : null
}

function Marker() {
  const target = useMassTarget()
  const summary = useMassSummary(target.partIds)
  const support = useSupport(target.partIds, summary)
  const outline = useMemo(() => outlineGeometry(support), [support])
  useEffect(() => () => outline.dispose(), [outline])
  useRedrawOnRemoval(outline)
  const axes = useMemo(() => axesGeometry(summary), [summary])
  useEffect(() => () => axes.dispose(), [axes])
  useRedrawOnRemoval(axes)
  if (summary.partCount === 0) return null
  const m = materials()
  const k = gyration(summary)
  const radius = Math.max(0.08 * Math.min(...k.map((x) => Math.max(x, 1))), 1.5)
  return (
    <group userData={OVERLAY}>
      <mesh
        position={summary.cogMm}
        material={m.ball}
        raycast={noRaycast}
        userData={OVERLAY}
        renderOrder={4}
      >
        <sphereGeometry args={[radius, 16, 12]} />
      </mesh>
      <lineSegments
        geometry={axes}
        material={m.axes}
        raycast={noRaycast}
        userData={OVERLAY}
        renderOrder={4}
      />
      {support && (
        <>
          <lineLoop
            geometry={outline}
            material={m.outline}
            raycast={noRaycast}
            userData={OVERLAY}
            renderOrder={4}
          />
          <mesh
            position={[support.cog[0], 0, support.cog[1]]}
            material={m.ball}
            raycast={noRaycast}
            userData={OVERLAY}
            renderOrder={4}
          >
            <sphereGeometry args={[radius / 2, 12, 8]} />
          </mesh>
        </>
      )}
    </group>
  )
}
