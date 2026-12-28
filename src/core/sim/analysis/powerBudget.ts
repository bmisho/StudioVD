import type { BlockDef, EdgeId, SceneDocument, SchematicNode } from "@/core/schema"
import { paramDefsOf } from "../models/registry"
import { effectiveParam } from "../params"
import type { SimResult } from "../engine/results"
import type { Diagnostic } from "../engine/types"
import type { WorstCase } from "./worstCase"

// Power budget (PLAN 19.5): electrical power only, as each block draws or gives it, now and in
// the worst case. What a motor passes on to its shaft counts as used.

/** One operating point of a block. */
export interface PowerPoint {
  /** W: what a source gives, or a load takes. */
  power: number
  /** At a source's + pin: V, and A out of it. */
  volts: number
  amps: number
}

export interface SourceRow {
  node: string
  label: string
  now: PowerPoint
  worst: PowerPoint
  /** Hours from the charge set, at that current throughout; null when not known. */
  life: { now: number | null; worst: number | null }
}

export interface LoadRow {
  node: string
  label: string
  /** W taken; a converter's is what it loses. */
  now: number
  worst: number
}

export interface PowerBudget {
  /** False when either solve failed: the numbers are then its last try. */
  solved: boolean
  sources: SourceRow[]
  loads: LoadRow[]
  total: { now: number; worst: number }
  /** What goes wrong only in the worst case. */
  onlyWorst: Diagnostic[]
}

type Doc = Pick<SceneDocument, "schematic">

const SOURCES = new Set(["electrical.battery@1", "electrical.supply@1"])

/** Electrical power into a block, W. */
function drawn(def: BlockDef, node: string, r: SimResult): number {
  return def.ports
    .filter((p) => p.domain === "electrical")
    .reduce((sum, p) => {
      const at = r.ports[`${node}/${p.key}`]
      return at ? sum + at.effort * at.flow : sum
    }, 0)
}

function given(def: BlockDef, node: string, r: SimResult): PowerPoint {
  const [pos, neg] = [r.ports[`${node}/pos`], r.ports[`${node}/neg`]]
  return {
    power: -drawn(def, node, r),
    volts: (pos?.effort ?? 0) - (neg?.effort ?? 0),
    amps: -(pos?.flow ?? 0),
  }
}

function life(def: BlockDef, node: SchematicNode, amps: number): number | null {
  const of = (key: string) => {
    const p = paramDefsOf(def).find((d) => d.key === key)
    const v = p ? effectiveParam(p, node.paramValues) : 0
    return typeof v === "number" ? v : 0
  }
  const capacity = def.simModel === "electrical.battery@1" ? of("capacity") : 0
  return capacity > 0 && amps > 1e-9 ? (capacity * of("charge")) / amps : null
}

const TINY = 1e-9

export function powerBudget(doc: Doc, now: SimResult, worst: WorstCase): PowerBudget {
  const sources: SourceRow[] = []
  const loads: LoadRow[] = []
  for (const node of Object.values(doc.schematic.nodes)) {
    const def = doc.schematic.blockDefs[node.blockDefId]
    if (!def) continue
    const row = { node: node.id as string, label: node.label }
    if (def.simModel !== undefined && SOURCES.has(def.simModel)) {
      const [a, b] = [given(def, node.id, now), given(def, node.id, worst.result)]
      sources.push({
        ...row,
        now: a,
        worst: b,
        life: { now: life(def, node, a.amps), worst: life(def, node, b.amps) },
      })
      continue
    }
    const [a, b] = [drawn(def, node.id, now), drawn(def, node.id, worst.result)]
    if (Math.abs(a) > TINY || Math.abs(b) > TINY) loads.push({ ...row, now: a, worst: b })
  }
  // A cable's wires lose power too: one line per cable, all its wires together.
  const cables = new Map<string, LoadRow>()
  for (const [id, w] of Object.entries(now.wires)) {
    const at = worst.result.wires[id as EdgeId]?.watts ?? 0
    const row = cables.get(w.cable) ?? { node: id, label: `${w.label} (cable)`, now: 0, worst: 0 }
    cables.set(w.cable, { ...row, now: row.now + w.watts, worst: row.worst + at })
  }
  for (const row of cables.values()) if (row.now > TINY || row.worst > TINY) loads.push(row)
  loads.sort((a, b) => b.worst - a.worst)
  const sum = (of: (s: SourceRow) => PowerPoint) =>
    sources.reduce((t, s) => t + Math.max(0, of(s).power), 0)
  return {
    solved: now.converged && worst.result.converged,
    sources,
    loads,
    total: { now: sum((s) => s.now), worst: sum((s) => s.worst) },
    onlyWorst: worst.onlyThen,
  }
}
