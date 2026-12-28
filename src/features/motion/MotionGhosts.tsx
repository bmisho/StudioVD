import { useMemo } from "react"
import { MeshBasicMaterial } from "three"
import type { MateId, PartId, Pose, Vec3 } from "@/core/schema"
import { GhostPart } from "@/features/assembly/GhostPart"
import type { GhostTone } from "@/features/assembly/GhostAsset"
import { MAX_GHOSTS } from "@/features/assembly/MatePreview"
import { noRaycast } from "@/features/viewport/picking/pickTarget"
import { useRedrawOnRemoval } from "@/features/viewport/renderer/useRedrawOnRemoval"
import { readSceneTokens } from "@/features/viewport/theme/sceneTokens"
import { OVERLAY } from "@/features/viewport/thumbnail/overlay"
import { useMotionStore, type MotionRun } from "@/store/session/motionStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { posesAt } from "./motionPoses"
import { useMotionRun } from "./useMotionRun"

/** Positions drawn at once, spread over the range. */
const FAN = 8

let marker: MeshBasicMaterial | null = null
/** Seen through the parts: where they touch is usually inside one. */
const markerMaterial = () =>
  (marker ??= new MeshBasicMaterial({
    color: readSceneTokens().clash,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  }))

interface Ghost {
  key: string
  part: PartId
  pose: Pose
  tone: GhostTone
}

const placed = (run: MotionRun, q: number) => posesAt(run.doc.parts, run.model, run.sweep, q)

/** The moving parts at a few positions over the range, fewer when there are many parts. */
function fanOf(run: MotionRun): Ghost[] {
  const { samples, moving } = run.result
  const n = Math.min(FAN, samples.length, Math.floor(MAX_GHOSTS / 2 / Math.max(moving.length, 1)))
  if (n < 2) return []
  return Array.from({ length: n }, (_, k) =>
    Math.round((k * (samples.length - 1)) / (n - 1))
  ).flatMap((i) => {
    const s = samples[i]
    if (!s || s.q === run.sweep.zero) return []
    return [...placed(run, s.q)].map(([part, pose]): Ghost => ({
      key: `fan-${i}-${part}`,
      part,
      pose,
      tone: "fan",
    }))
  })
}

/** The position picked: the moving parts there, and every part that collides, in red. */
function shownOf(run: MotionRun, index: number): { ghosts: Ghost[]; marks: Vec3[] } {
  const s = run.result.samples[index]
  if (!s) return { ghosts: [], marks: [] }
  const hit = new Set(s.clashes.flatMap((c) => [c.a, c.b]))
  const poses = s.q === run.sweep.zero ? new Map<PartId, Pose>() : placed(run, s.q)
  for (const id of hit) {
    const part = run.doc.parts[id]
    if (part && !poses.has(id)) poses.set(id, part.pose)
  }
  const ghosts = [...poses].slice(0, MAX_GHOSTS / 2).map(([part, pose]): Ghost => ({
    key: `at-${part}`,
    part,
    pose,
    tone: hit.has(part) ? "clash" : "ghost",
  }))
  const cables = s.cables.flatMap(({ issue }) => (issue.kind === "short" ? [] : [issue.at]))
  return { ghosts, marks: [...s.clashes.map((c) => c.at), ...cables] }
}

/**
 * A motion check in 3D (PLAN 20.4), while its mate is the one selected: a fan of see-through
 * ghosts over the range, the picked position stronger, colliding parts red with a dot where
 * they are deepest in each other. Overlays: never picked, never in bounds or exports.
 */
export function MotionGhosts() {
  const mate = useSessionStore((s): MateId | null => {
    const only = s.selection.length === 1 ? s.selection[0] : undefined
    return only?.kind === "mate" ? only.id : null
  })
  const run = useMotionRun(mate)
  const index = useMotionStore((s) => s.index)
  const fan = useMemo(() => (run ? fanOf(run) : []), [run])
  const shown = useMemo(() => (run ? shownOf(run, index) : null), [run, index])
  useRedrawOnRemoval(shown)
  if (!run || !shown) return null
  return (
    <group userData={OVERLAY}>
      {[...fan, ...shown.ghosts].map((g) => (
        <GhostPart key={g.key} partId={g.part} pose={g.pose} tone={g.tone} />
      ))}
      {shown.marks.map((p, i) => (
        <mesh
          key={i}
          position={p}
          material={markerMaterial()}
          raycast={noRaycast}
          userData={OVERLAY}
          renderOrder={4}
        >
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
      ))}
    </group>
  )
}
