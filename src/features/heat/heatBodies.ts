import type { HeatSource } from "@/core/sim/analysis/heatSources"
import type { Box, HotBody, NamedMaterial } from "@/core/thermal/heatReport"
import { emissivityOf } from "@/core/thermal/surfaces"
import type { Part, PartId, SceneDocument } from "@/core/schema"
import { matrixOf } from "@/features/motion/motionPoses"
import type { Solid } from "@/features/motion/solid"
import type { PlacedSolid } from "@/features/order/surfacePieces"
import { enclosing } from "./enclosing"
import { outsideOf } from "./outside"

export interface HeatBodies {
  bodies: HotBody[]
  boxes: Box[]
  /** The parts of each body and box, by its id. */
  parts: Record<string, PartId[]>
  /** Blocks that give off heat and have no visible part. */
  unplaced: HeatSource[]
}

interface Closed {
  id: string
  walls: Set<PartId>
}

/** Less heat than this is left out, W. */
const LEAST_W = 1e-3

const has = <T>(r: Readonly<Record<string, T>>, id: string): T | undefined =>
  Object.hasOwn(r, id) ? r[id] : undefined

/** The materials a part is drawn with, its own first. */
function materialsOf(doc: SceneDocument, part: Part): NamedMaterial[] {
  const ids = [part.materialId, ...(part.materialSlots ?? []).map((s) => s.materialId)]
  return [...new Set(ids)].flatMap((id) => {
    const m = id ? has(doc.materials, id) : undefined
    return m ? [{ part: part.name, material: m.name, key: m.builtinKey ?? null }] : []
  })
}

/** What the parts are mated to: other parts, not each other. */
function touching(doc: SceneDocument, own: ReadonlySet<PartId>): Part[] {
  const out = new Map<PartId, Part>()
  for (const mate of Object.values(doc.mates)) {
    if (mate.suppressed) continue
    const [a, b] = [has(doc.anchors, mate.anchorA)?.partId, has(doc.anchors, mate.anchorB)?.partId]
    if (!a || !b || own.has(a) === own.has(b)) continue
    const part = has(doc.parts, own.has(a) ? b : a)
    if (part?.visible) out.set(part.id, part)
  }
  return [...out.values()]
}

/** Where the heat comes off in 3D: every component whose block gives some, and the boxes round them. */
export function heatBodies(
  doc: SceneDocument,
  sources: readonly HeatSource[],
  solid: (part: Part) => Solid | null
): HeatBodies {
  const placed = new Map<PartId, PlacedSolid>()
  for (const part of Object.values(doc.parts)) {
    const s = part.visible ? solid(part) : null
    if (s) placed.set(part.id, { solid: s, world: matrixOf(part.pose) })
  }
  const solidsOf = (ids: readonly PartId[]) =>
    ids.flatMap((id) => {
      const s = placed.get(id)
      return s ? [s] : []
    })
  /** A bare metal shines less: of several materials, the biggest part's counts. */
  const surfaceOf = (ids: readonly PartId[]) => {
    const size = (id: PartId) => solidsOf([id]).reduce((v, s) => v + s.solid.box.min.distanceTo(s.solid.box.max), 0) // prettier-ignore
    const biggest = [...ids].sort((a, b) => size(b) - size(a))[0]
    const part = biggest && has(doc.parts, biggest)
    const key = part ? (materialsOf(doc, part)[0]?.key ?? null) : null
    return outsideOf(solidsOf(ids), emissivityOf(key))
  }

  /** Two components that share a wall are in the same box, whichever walls each sees. */
  const closed: Closed[] = []
  const boxOf = new Map<string, Closed>()
  const join = (walls: readonly PartId[]): Closed | null => {
    if (walls.length === 0) return null
    const same = closed.find((b) => walls.some((w) => b.walls.has(w)))
    const box = same ?? { id: `box ${closed.length + 1}`, walls: new Set<PartId>() }
    for (const w of walls) box.walls.add(w)
    if (!same) closed.push(box)
    return box
  }

  const out: HeatBodies = { bodies: [], boxes: [], parts: {}, unplaced: [] }
  for (const source of sources) {
    if (Math.max(source.now, source.worst) < LEAST_W) continue
    const component = Object.values(doc.components).find((c) => c.nodeId === source.node)
    const ids = Object.values(component?.parts ?? {}).filter((id) => placed.has(id))
    const surface = surfaceOf(ids)
    if (!component || !surface) {
      out.unplaced.push(source)
      continue
    }
    const own = new Set(ids)
    const others = new Map([...placed].filter(([id]) => !own.has(id)))
    const walls = enclosing(solidsOf(ids), others)
    const box = walls ? join(walls) : null
    out.parts[component.id] = ids
    out.bodies.push({
      id: component.id,
      name: has(doc.groups, component.groupId)?.name ?? component.designator,
      watts: { now: source.now, worst: source.worst },
      surface,
      materials: ids.flatMap((id) => {
        const part = has(doc.parts, id)
        return part ? materialsOf(doc, part) : []
      }),
      touches: touching(doc, own).flatMap((p) => materialsOf(doc, p)),
      box: null,
    })
    if (box) boxOf.set(component.id, box)
  }
  for (const body of out.bodies) body.box = boxOf.get(body.id)?.id ?? null
  for (const { id, walls } of new Set(boxOf.values())) {
    const surface = surfaceOf([...walls])
    const parts = [...walls].flatMap((w) => has(doc.parts, w) ?? [])
    if (!surface) continue
    const name = parts.map((p) => p.name).join(" and ")
    out.boxes.push({ id, name, surface, materials: parts.flatMap((p) => materialsOf(doc, p)) })
    out.parts[id] = [...walls]
  }
  return out
}
