import type { NodeId, SceneDocument } from "@/core/schema"
import { CD_ORIFICE } from "./hydro"
import type { Overflow, Tray } from "./floodDrain"
import type { SimResult } from "./engine/results"
import { density } from "./engine/fluid"
import { findModel } from "./models/registry"
import { effectiveParam } from "./params"

// Reads a tray's flood-and-drain set-up from the schematic (Phase 17.5): the holes and
// standpipes wired to its bottom, and the inflow at its fill port from the last solve.

type SchematicState = SceneDocument["schematic"]

const key = (node: string, port: string) => `${node}/${port}`

/** Every `node/port` wired (directly or through other wires) to `start`. */
function netOf(schematic: SchematicState, start: string): Set<string> {
  const links = new Map<string, string[]>()
  const link = (a: string, b: string) => links.set(a, [...(links.get(a) ?? []), b])
  for (const e of Object.values(schematic.edges)) {
    const [a, b] = [key(e.source, e.sourcePort), key(e.target, e.targetPort)]
    link(a, b)
    link(b, a)
  }
  const seen = new Set([start])
  const todo = [start]
  for (let at = todo.pop(); at !== undefined; at = todo.pop())
    for (const next of links.get(at) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      todo.push(next)
    }
  return seen
}

/** A node's model id (without its major) and number parameters, as the solver reads them. */
function blockOf(schematic: SchematicState, node: string) {
  const n = Object.hasOwn(schematic.nodes, node) ? schematic.nodes[node as NodeId] : undefined
  const def =
    n && Object.hasOwn(schematic.blockDefs, n.blockDefId)
      ? schematic.blockDefs[n.blockDefId]
      : undefined
  if (!n || !def) return undefined
  const model = findModel(def.simModel)
  const num = (k: string): number => {
    const p = def.params.find((x) => x.key === k) ?? model?.params.find((x) => x.key === k)
    const v = p ? effectiveParam(p, n.paramValues) : undefined
    return typeof v === "number" ? v : NaN
  }
  return { model: model?.id, num }
}

export interface TraySetup {
  tray: Tray
  /** Volume inflow at the fill port in the last solve, m³/s (undefined before a solve). */
  inflow: number | undefined
  /** Hole blocks and standpipes found on the bottom. */
  holeBlocks: number
}

/** The set-up of the `fluid.tank` at `node`, or undefined for any other block. */
export function traySetup(
  schematic: SchematicState,
  node: NodeId,
  result: SimResult | null
): TraySetup | undefined {
  const tank = blockOf(schematic, node)
  if (tank?.model !== "fluid.tank") return undefined
  const height = tank.num("height")
  const shape = {
    area: tank.num("area"),
    height,
    mediaHeight: Math.min(tank.num("mediaHeight"), height),
    porosity: tank.num("porosity"),
  }
  let cdArea = 0
  let holeBlocks = 0
  const standpipes: Overflow[] = []
  for (const at of netOf(schematic, key(node, "bottom"))) {
    const [other, port] = at.split("/")
    if (!other || other === node) continue
    const b = blockOf(schematic, other)
    if (b?.model === "fluid.orifice" && (port === "a" || port === "b")) {
      const d = b.num("diameter")
      const cd = Number.isFinite(b.num("cd")) ? b.num("cd") : CD_ORIFICE
      cdArea += b.num("holes") * cd * (Math.PI / 4) * d * d
      holeBlocks++
    } else if (b?.model === "fluid.standpipe" && port === "a")
      standpipes.push({ diameter: b.num("diameter"), height: b.num("height") })
  }
  const fill = result?.ports[key(node, "in")]
  return {
    tray: { shape, holes: { cdArea }, standpipes, start: Math.min(tank.num("level"), height) },
    inflow: fill ? fill.flow / density("water", 0) : undefined,
    holeBlocks,
  }
}
