import { Box3 } from "three"
import { clearing, explosion, reach } from "@/core/assembly/order/explode"
import { fastenerTools } from "@/core/assembly/order/fasteners"
import { assemblyPlan } from "@/core/assembly/order/plan"
import { assemblyUnits, type AssemblyUnit } from "@/core/assembly/order/units"
import type { Bounds } from "@/core/geometry/meshData"
import type { Part, SceneDocument } from "@/core/schema"
import { matrixOf } from "@/features/motion/motionPoses"
import { solidOf, type Solid } from "@/features/motion/solid"
import { assetBoxGeometry } from "@/features/viewport/parts/assetBoxGeometry"
import { assetCache } from "@/features/viewport/parts/assetCache"
import { useDocumentStore } from "@/store/document/documentStore"
import { useOrderStore, type OrderRun } from "@/store/session/orderStore"
import { removalQueries } from "./removal"
import type { PlacedSolid } from "./surfacePieces"
import { fastenerRooms } from "./fastenerRooms"

// Works out an order of assembly on the main thread, where the meshes and their BVHs are, a few
// milliseconds at a time, as the motion check does.

const SLICE_MS = 10
export const DEFAULT_TOOL_MM = 100

/** False once anything the order was worked out from has changed. */
export const sameParts = (a: SceneDocument, b: SceneDocument): boolean =>
  a === b ||
  (a.parts === b.parts &&
    a.assets === b.assets &&
    a.anchors === b.anchors &&
    a.mates === b.mates &&
    a.components === b.components &&
    a.groups === b.groups)

export function* orderWork(
  doc: SceneDocument,
  toolLengthMm: number,
  solid: (part: Part) => Solid | null
): Generator<number, Omit<OrderRun, "boxes">> {
  const units = assemblyUnits(doc)
  const solidsOf = new Map<string, PlacedSolid[]>()
  const boxes = new Map<string, Bounds>()
  for (const u of units) {
    const placed = u.parts.flatMap((id): PlacedSolid[] => {
      const part = doc.parts[id]
      const s = part && solid(part)
      return part && s ? [{ solid: s, world: matrixOf(part.pose) }] : []
    })
    solidsOf.set(u.id, placed)
    const box = new Box3()
    for (const p of placed) box.union(p.solid.box.clone().applyMatrix4(p.world))
    if (!box.isEmpty()) boxes.set(u.id, { min: box.min.toArray(), max: box.max.toArray() })
    yield 0
  }
  const size = (id: string) => {
    const b = boxes.get(id)
    return b ? b.max.reduce((v, m, k) => v * (m - (b.min[k] ?? 0) + 1e-3), 1) : 0
  }
  const boxesOf = (of: readonly AssemblyUnit[]) =>
    of.flatMap((u) => {
      const b = boxes.get(u.id)
      return b ? [b] : []
    })
  const { blocks, pairs } = removalQueries(solidsOf)
  const plan = yield* assemblyPlan(units, {
    size: (u) => size(u.id),
    depth: (u, along) => {
      const [box] = boxesOf([u])
      if (!box) return 0
      const [near, far] = reach(box, along)
      return far - near
    },
    travel: (u, others, out) => clearing(boxesOf([u]), boxesOf(others), out, 0),
    blocks,
  })
  const rooms = fastenerRooms(fastenerTools(doc), units, plan, solidsOf, toolLengthMm)
  let step = rooms.next()
  while (!step.done) {
    yield 1
    step = rooms.next()
  }
  return {
    doc,
    units,
    plan,
    explosion: explosion(plan, boxes),
    tools: step.value,
    toolLengthMm,
    fits: pairs(),
  }
}

let token = 0

export function cancelOrder(): void {
  token++
  useOrderStore.setState({ running: null })
}

export async function startOrder(toolLengthMm: number): Promise<void> {
  const mine = ++token
  const { doc } = useDocumentStore.getState()
  let boxes = 0
  const work = orderWork(doc, toolLengthMm, (part) => {
    const asset = Object.hasOwn(doc.assets, part.assetId) ? doc.assets[part.assetId] : undefined
    if (!asset) return null
    const loaded = assetCache.getFor(asset)?.geometry
    if (!loaded) boxes++
    return solidOf(loaded ?? assetBoxGeometry(asset))
  })
  useOrderStore.setState({ running: { progress: 0 }, run: null, view: null, message: null })
  try {
    for (;;) {
      const until = performance.now() + SLICE_MS
      let step = work.next()
      while (!step.done && performance.now() < until) step = work.next()
      if (step.done) {
        useOrderStore.setState({ running: null, run: { ...step.value, boxes } })
        return
      }
      useOrderStore.setState({ running: { progress: step.value } })
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (mine !== token) return
      if (!sameParts(useDocumentStore.getState().doc, doc)) {
        useOrderStore.setState({ running: null, message: "The assembly changed: try again." })
        return
      }
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    useOrderStore.setState({ running: null, message: `It stopped: ${reason}` })
  }
}
