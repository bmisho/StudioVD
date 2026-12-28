import { Vector3 } from "three"
import type { FastenerTool } from "@/core/assembly/order/fasteners"
import type { AssemblyPlan } from "@/core/assembly/order/plan"
import { clearRadius, widestRadius } from "@/core/assembly/order/toolAccess"
import type { AssemblyUnit } from "@/core/assembly/order/units"
import { cross, normalize } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import type { ToolRoom } from "@/store/session/orderStore"
import type { PlacedSolid } from "./surfacePieces"

/** Of a hexagon's width over its corners, what is inside a socket that fits it. */
const SOCKET_CORE = 0.86

/** A mesh as loose triangles in the world. */
function looseOf({ solid, world }: PlacedSolid): Float64Array {
  const index = solid.geometry.getIndex()
  const position = solid.geometry.getAttribute("position")
  const count = index?.count ?? position.count
  const out = new Float64Array(3 * count)
  const p = new Vector3()
  for (let i = 0; i < count; i++)
    p.fromBufferAttribute(position, index?.getX(i) ?? i)
      .applyMatrix4(world)
      .toArray(out, 3 * i)
  return out
}

/**
 * The room for each fastener's tool (PLAN 22.4) at the moment it goes in: with only what is
 * there by then. Yields between fasteners.
 */
export function* fastenerRooms(
  tools: readonly FastenerTool[],
  units: readonly AssemblyUnit[],
  plan: AssemblyPlan,
  solidsOf: ReadonlyMap<string, readonly PlacedSolid[]>,
  lengthMm: number
): Generator<undefined, ToolRoom[]> {
  const loose = new Map<PlacedSolid, Float64Array>()
  const trianglesOf = (s: PlacedSolid) => {
    const had = loose.get(s) ?? looseOf(s)
    loose.set(s, had)
    return had
  }
  const out: ToolRoom[] = []
  for (const { part, tool, at, axis } of tools) {
    const unit = units.find((u) => u.parts.includes(part))
    if (!unit) continue
    const u = normalize(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const basis: [Vec3, Vec3] = [u, cross(axis, u)]
    const head = Math.max(
      0,
      ...(solidsOf.get(unit.id) ?? []).map((s) => widestRadius(trianglesOf(s), at, basis))
    )
    const step = plan.steps.find((s) => s.moves.includes(unit.id))
    const there = step ? [...step.onto, ...step.moves] : units.map((o) => o.id)
    let clear = Infinity
    for (const id of there) {
      if (id === unit.id) continue
      for (const s of solidsOf.get(id) ?? []) {
        const core = tool === "over" ? SOCKET_CORE * head : 0
        clear = Math.min(clear, clearRadius(trianglesOf(s), at, axis, lengthMm, basis, core))
      }
      yield
    }
    out.push({ unit: unit.id, tool, headMm: 2 * head, clearMm: 2 * clear })
  }
  return out
}
