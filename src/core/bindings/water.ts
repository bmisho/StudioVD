import type { SceneDocument } from "@/core/schema"
import type { SimResult } from "@/core/sim/engine/results"
import { findModel } from "@/core/sim/models/registry"
import { effectiveParam } from "@/core/sim/params"
import { mToMm } from "@/core/units"

// Water in 3D (PLAN 17.6): an open tank block linked to a part fills that part's inside up to
// the tank's level in the solve (or the time run's sample). Derived from the schematic link,
// so the document holds nothing new.

/** A tank's water, SI. */
export interface WaterFill {
  /** Level above the tank floor, m. */
  level: number
  /** Floor area, m². */
  area: number
  /** Floor to rim, m. */
  height: number
}

type Doc = Pick<SceneDocument, "schematic" | "components">

/** Water to draw, by the part each tank is linked to (its component's first part). */
export function waterOf(doc: Doc, result: SimResult): Record<string, WaterFill> {
  const out: Record<string, WaterFill> = {}
  const { nodes, blockDefs } = doc.schematic
  for (const node of Object.values(nodes)) {
    const def = Object.hasOwn(blockDefs, node.blockDefId) ? blockDefs[node.blockDefId] : undefined
    if (!def || findModel(def.simModel)?.id !== "fluid.tank") continue
    const c = node.componentInstanceId
    const instance =
      c !== undefined && Object.hasOwn(doc.components, c) ? doc.components[c] : undefined
    const part = instance ? Object.values(instance.parts)[0] : undefined
    const level = result.signals[`${node.id}/level`]
    if (!part || typeof level !== "number") continue
    const num = (key: string) => {
      const p = def.params.find((x) => x.key === key)
      const v = p ? effectiveParam(p, node.paramValues) : undefined
      return typeof v === "number" ? v : NaN
    }
    const [area, height] = [num("area"), num("height")]
    if (area > 0 && height > 0) out[part] = { level, area, height }
  }
  return out
}

/** Axis-aligned box in part-local mm. */
export interface Box {
  min: readonly [number, number, number]
  max: readonly [number, number, number]
}

/**
 * The water body inside a part's local bounds (Y up): the tank's rim is the top of the part,
 * so its floor is `height` below it; the footprint has the tank's area in the shape of the
 * part's footprint, centred, never wider than the part. A Eurobox's modelled inside matches
 * to a few mm (its rim width is the difference); any other part gets the same estimate.
 * Undefined when there is no water to draw.
 */
export function waterBox(bounds: Box, fill: WaterFill): Box | undefined {
  const [x0, y0, z0] = bounds.min
  const [x1, y1, z1] = bounds.max
  const [bx, bz] = [x1 - x0, z1 - z0]
  if (!(bx > 0 && bz > 0 && y1 > y0) || !(fill.level > 0)) return undefined
  const areaMm2 = mToMm(mToMm(fill.area))
  const scale = Math.min(1, Math.sqrt(areaMm2 / (bx * bz)))
  const [hx, hz] = [(bx * scale) / 2, (bz * scale) / 2]
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2]
  const floor = Math.max(y0, y1 - mToMm(fill.height))
  const top = Math.min(y1, floor + mToMm(Math.min(fill.level, fill.height)))
  if (top <= floor) return undefined
  return { min: [cx - hx, floor, cz - hz], max: [cx + hx, top, cz + hz] }
}
