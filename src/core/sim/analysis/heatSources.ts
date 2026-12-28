import type { SceneDocument } from "@/core/schema"
import { paramDefsOf } from "../models/registry"
import { effectiveParam } from "../params"
import type { SimResult } from "../engine/results"

// What turns into heat in each electrical block (PLAN 23.1): all the power that goes in and does
// not come out again, on wires, a shaft or in a pumped fluid. Light counts as heat.

export interface HeatSource {
  node: string
  label: string
  /** W, as the circuit is set now and with every motor held still. */
  now: number
  worst: number
}

export interface HeatSources {
  /** False when either solve failed: the numbers are then its last try. */
  solved: boolean
  sources: HeatSource[]
}

type Doc = Pick<SceneDocument, "schematic">

export function heatSources(doc: Doc, now: SimResult, worst: SimResult): HeatSources {
  const sources = Object.values(doc.schematic.nodes).flatMap((node): HeatSource[] => {
    const def = doc.schematic.blockDefs[node.blockDefId]
    if (!def?.ports.some((p) => p.domain === "electrical")) return []
    // A bench supply is somewhere else, and what it loses is not known.
    if (def.simModel === "electrical.supply@1") return []
    const param = (key: string): number => {
      const p = paramDefsOf(def).find((d) => d.key === key)
      const v = p ? effectiveParam(p, node.paramValues) : 0
      return typeof v === "number" ? v : 0
    }
    const heat = (r: SimResult): number => {
      // A battery gives power; what stays in it is lost in its own resistance.
      if (def.simModel === "electrical.battery@1")
        return (r.ports[`${node.id}/pos`]?.flow ?? 0) ** 2 * param("rInternal")
      return Math.max(0, r.power[node.id] ?? 0)
    }
    return [{ node: node.id, label: node.label, now: heat(now), worst: heat(worst) }]
  })
  return { solved: now.converged && worst.converged, sources }
}
