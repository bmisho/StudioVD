import { jointSweep, type SweepRefusal } from "@/core/physics/jointSweep"
import { physicsModelFromDocument } from "@/core/physics/physicsModel"
import type { MateId, Part, SceneDocument } from "@/core/schema"
import { deepEqual } from "@/core/util/deepEqual"
import { assetBoxGeometry } from "@/features/viewport/parts/assetBoxGeometry"
import { assetCache } from "@/features/viewport/parts/assetCache"
import { partObstacles } from "@/features/viewport/parts/partObstacles"
import { useDocumentStore } from "@/store/document/documentStore"
import { useMotionStore } from "@/store/session/motionStore"
import { motionCheck } from "./motionSweep"
import { solidOf } from "./solid"

// Runs a motion check on the main thread, where the meshes and their BVHs are, a few
// milliseconds at a time: the window stays live and Cancel works.

const SLICE_MS = 10
/** Overlaps shallower than this are fits and the facets of round parts, mm. */
export const CLASH_TOLERANCE_MM = 0.1

export const REFUSALS: Readonly<Record<SweepRefusal, string>> = {
  notAJoint: "This mate moves nothing now: it is suppressed, or its parts are hidden.",
  grounded: "Both of its parts are fixed to the ground, so it cannot move.",
  coupledLoop:
    "A gear or belt joins it to a joint in the same closed loop, which this check cannot follow. Use test mode.",
  locked: "The closed loop it is part of leaves it no way to move.",
  loose:
    "The closed loop it is part of can move in more than one way, so this joint alone does not decide where the parts go. Set another of its joints to Fixed, or use test mode.",
}

let token = 0

/** The mates as the check saw them; the checked mate's own limits do not matter to it. */
function sameMates(a: SceneDocument["mates"], b: SceneDocument["mates"], mate: MateId): boolean {
  if (a === b) return true
  const ids = Object.keys(a) as MateId[]
  if (ids.length !== Object.keys(b).length) return false
  return ids.every((id) => {
    const [x, y] = [a[id], b[id]]
    if (x === y) return true
    if (!x || !y || id !== mate) return false
    return deepEqual({ ...x, limits: null }, { ...y, limits: null })
  })
}

/** False once anything the check looked at has changed. */
export const sameAssembly = (a: SceneDocument, b: SceneDocument, mate: MateId): boolean =>
  a === b ||
  (a.parts === b.parts &&
    a.assets === b.assets &&
    a.anchors === b.anchors &&
    a.couplings === b.couplings &&
    a.connectors === b.connectors &&
    sameMates(a.mates, b.mates, mate))

export function cancelMotionCheck(): void {
  token++
  useMotionStore.setState({ running: null })
}

/** Checks the mate from `from` to `to` in its own coordinate (rad or mm). */
export async function startMotionCheck(
  mate: MateId,
  range: { from: number; to: number; step: number }
): Promise<void> {
  const mine = ++token
  const { doc } = useDocumentStore.getState()
  const model = physicsModelFromDocument(doc)
  const found = jointSweep(model, mate)
  if (!found.ok) {
    useMotionStore.setState({ run: null, running: null, message: REFUSALS[found.reason] })
    return
  }
  const { sweep } = found
  useMotionStore.setState({ running: { mate, progress: 0 }, run: null, message: null })
  let boxes = 0
  const work = motionCheck({
    doc,
    model,
    sweep,
    ...range,
    toleranceMm: CLASH_TOLERANCE_MM,
    solid: (part: Part) => {
      const asset = Object.hasOwn(doc.assets, part.assetId) ? doc.assets[part.assetId] : undefined
      if (!asset) return null
      const loaded = assetCache.getFor(asset)?.geometry
      if (!loaded) boxes++ // its box while the mesh is not in, as the 3D view draws it
      return solidOf(loaded ?? assetBoxGeometry(asset))
    },
    obstacles: (parts) => partObstacles({ parts, assets: doc.assets }).clear,
  })
  try {
    for (;;) {
      const until = performance.now() + SLICE_MS
      let step = work.next()
      while (!step.done && performance.now() < until) step = work.next()
      if (step.done) {
        const result = step.value
        const index = Math.max(
          0,
          result.samples.findIndex((s) => s.q === sweep.zero)
        )
        useMotionStore.setState({
          running: null,
          run: { mate, doc, model, sweep, result, boxes },
          index,
        })
        return
      }
      useMotionStore.setState({ running: { mate, progress: step.value } })
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (mine !== token) return
      if (!sameAssembly(useDocumentStore.getState().doc, doc, mate)) {
        useMotionStore.setState({ running: null, message: "The assembly changed: check again." })
        return
      }
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    useMotionStore.setState({ running: null, message: `The check stopped: ${reason}` })
  }
}
