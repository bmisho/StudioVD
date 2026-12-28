import { fromPose } from "@/core/math/rigid"
import { dot, normalize, rotate, scale } from "@/core/math/vec3"
import type { PartId, SceneDocument, Vec3 } from "@/core/schema"

/** What is put in place in one go (PLAN 22.1). */
export interface AssemblyUnit {
  id: string
  name: string
  parts: PartId[]
  grounded: boolean
  /** Directions worth trying to take it out along, unit vectors in the world, likeliest first. */
  directions: Vec3[]
  /** The lines of its mates, by the unit at the other side. */
  joined: { to: string; axis: Vec3 }[]
}

type Doc = Pick<SceneDocument, "parts" | "anchors" | "mates" | "components" | "groups">

const WORLD: readonly Vec3[] = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
]

/**
 * The visible parts as units: a library component that holds itself together (it has mates of
 * its own, as a potentiometer has) is bought whole and is one unit; any other part is its own.
 * A component goes by its group's name, which people rename.
 */
export function assemblyUnits(doc: Doc): AssemblyUnit[] {
  const whole = new Map<PartId, { id: string; name: string }>()
  for (const c of Object.values(doc.components)) {
    const ids = Object.values(c.parts)
    if (ids.length > 1 && Object.keys(c.mates).length === 0) continue
    const name = Object.hasOwn(doc.groups, c.groupId) ? doc.groups[c.groupId]?.name : undefined
    for (const p of ids) whole.set(p, { id: c.id, name: name ?? c.designator })
  }
  const units = new Map<string, AssemblyUnit>()
  const unitOf = new Map<PartId, AssemblyUnit>()
  for (const part of Object.values(doc.parts)) {
    if (!part.visible) continue
    const { id, name } = whole.get(part.id) ?? part
    const unit = units.get(id) ?? {
      id,
      name,
      parts: [],
      grounded: false,
      directions: [],
      joined: [],
    }
    unit.parts.push(part.id)
    unit.grounded ||= part.grounded
    units.set(id, unit)
    unitOf.set(part.id, unit)
  }
  for (const mate of Object.values(doc.mates)) {
    if (mate.suppressed) continue
    const [a, b] = [mate.anchorA, mate.anchorB].map((id) => {
      const anchor = Object.hasOwn(doc.anchors, id) ? doc.anchors[id] : undefined
      const part = anchor && doc.parts[anchor.partId]
      const unit = part && unitOf.get(part.id)
      return anchor && unit
        ? { unit, z: normalize(rotate(fromPose(part.pose).q, anchor.frame.z)) }
        : null
    })
    if (!a || !b || a.unit === b.unit) continue
    // Out of the face it is mated to: along the other side's normal, then the other way.
    addDirections(a.unit, b.z)
    addDirections(b.unit, a.z)
    a.unit.joined.push({ to: b.unit.id, axis: b.z })
    b.unit.joined.push({ to: a.unit.id, axis: a.z })
  }
  for (const u of units.values()) for (const d of WORLD) addDirection(u, d)
  return [...units.values()]
}

function addDirections(unit: AssemblyUnit, d: Vec3): void {
  addDirection(unit, d)
  addDirection(unit, scale(d, -1))
}

function addDirection(unit: AssemblyUnit, d: Vec3): void {
  if (!unit.directions.some((e) => dot(e, d) > 0.9999)) unit.directions.push(d)
}
