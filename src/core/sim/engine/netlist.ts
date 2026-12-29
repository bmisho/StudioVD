import type {
  BlockDef,
  Domain,
  EdgeId,
  Medium,
  NodeId,
  ParamValue,
  SceneDocument,
} from "@/core/schema"
import { CONSERVED_DOMAINS } from "@/core/schema/schematic"
import { paramDefsOf } from "../models/registry"
import { effectiveParam } from "../params"
import { behaviourOf } from "./behaviours"
import { sentFrom } from "./behaviours/firmware"
import { groundingDiagnostics } from "./grounding"
import { stepDrivers } from "../firmware/steps"
import { linkSteppers } from "./stepperLinks"
import { wireBlock, type WireRuns } from "./wires"
import {
  NOTHING_INJECTED,
  type Behaviour,
  type Diagnostic,
  type Injected,
  type Instance,
  type SignalValue,
} from "./types"

// The netlist compiler (PLAN 12.2): conserved ports joined by wires become nets (union-find),
// one unknown per net that is not a reference, plus each block's branch unknowns.

export const portId = (node: string, port: string) => `${node}/${port}`

export interface Net {
  domain: Domain
  ports: string[]
  /** Ground, frame or atmosphere: effort 0, no unknown. */
  reference: boolean
  /** Fluid nets: their island's medium. */
  medium?: Medium
  /** Its effort's index in the unknowns, or -1 for a reference. */
  unknown: number
}

export interface Block {
  inst: Instance
  def: BlockDef
  behaviour: Behaviour
  /** Net index of each conserved port, by port key. */
  nets: Record<string, number>
  /** The driving output (`node/port`) of each connected signal input, by port key. */
  drivers: Record<string, string>
  /** Index of the first branch unknown, and how many. */
  firstBranch: number
  branches: number
  /** Inputs fed through a gain (light paths from 3D), by port key. */
  gains: Record<string, number>
  /** Only a wire a cable carries (`wires.ts`): the cable, and the blocks at the wire's ends. */
  carried?: { cable: string; joins: NodeId[] }
}

export interface Netlist {
  nets: Net[]
  blocks: Block[]
  unknowns: number
  diagnostics: Diagnostic[]
}

/** The schematic, and which of its wires run in cables (PLAN 20.6). */
type Schematic = Pick<SceneDocument, "schematic"> & { wires?: WireRuns }

function find(parent: number[], i: number): number {
  let r = i
  while (parent[r] !== r) r = parent[r] ?? r
  while (parent[i] !== r) [parent[i], i] = [r, parent[i] ?? r]
  return r
}

/** Bound values for parameters the block has (a bound value wins over the block's own). */
function boundParams(def: BlockDef, bound: Readonly<Record<string, ParamValue>> | undefined) {
  const out: Record<string, ParamValue> = {}
  for (const [key, v] of Object.entries(bound ?? {}))
    if (paramDefsOf(def).some((p) => p.key === key)) out[key] = v
  return out
}

/** Parameter values: the block's own, else its definition's default, else the model's. */
function paramsOf(def: BlockDef, values: Readonly<Record<string, ParamValue>>) {
  const out: Record<string, ParamValue> = {}
  for (const p of paramDefsOf(def)) out[p.key] = effectiveParam(p, values)
  return out
}

export function compileNetlist(
  doc: Schematic,
  state: Readonly<Record<string, Record<string, SignalValue>>> = {},
  injected: Injected = NOTHING_INJECTED
): Netlist {
  const { nodes, edges, blockDefs } = doc.schematic
  const diagnostics: Diagnostic[] = []
  // Every conserved port gets an index; wires join them.
  const index = new Map<string, number>()
  const domains: Domain[] = []
  const media: (Medium | undefined)[] = []
  for (const node of Object.values(nodes)) {
    const def = blockDefs[node.blockDefId]
    for (const p of def?.ports ?? [])
      if (CONSERVED_DOMAINS.has(p.domain)) {
        index.set(portId(node.id, p.key), domains.length)
        domains.push(p.domain)
        media.push(p.medium)
      }
  }
  const parent = domains.map((_, i) => i)
  const drivers = new Map<string, string>()
  const steps = stepDrivers(doc)
  const carried: { id: EdgeId; a: number; b: number; joins: NodeId[] }[] = []
  for (const e of Object.values(edges)) {
    const [a, b] = [
      index.get(portId(e.source, e.sourcePort)),
      index.get(portId(e.target, e.targetPort)),
    ]
    const run = doc.wires && Object.hasOwn(doc.wires, e.id) ? doc.wires[e.id] : undefined
    if (a !== undefined && b !== undefined && run && domains[a] === "electrical")
      carried.push({ id: e.id, a, b, joins: [...new Set([e.source, e.target])] })
    else if (a !== undefined && b !== undefined) parent[find(parent, a)] = find(parent, b)
    else drivers.set(portId(e.target, e.targetPort), portId(e.source, sentFrom(doc, e)))
  }
  // Inputs driven from 3D: a value of their own, or another block's output through a gain.
  for (const id of Object.keys(injected.signals)) drivers.set(id, `bind:${id}`)
  const gains = new Map<string, number>()
  for (const [id, link] of Object.entries(injected.light)) {
    drivers.set(id, link.from)
    gains.set(id, link.gain)
  }
  const netOf = new Map<number, number>()
  const nets: Net[] = []
  for (const [id, i] of index) {
    const root = find(parent, i)
    let n = netOf.get(root)
    if (n === undefined) {
      n = nets.length
      netOf.set(root, n)
      nets.push({ domain: domains[i] ?? "electrical", ports: [], reference: false, unknown: -1 })
    }
    nets[n]?.ports.push(id)
  }
  const netIndex = (id: string) => netOf.get(find(parent, index.get(id) ?? 0)) ?? 0

  const blocks: Block[] = []
  for (const node of Object.values(nodes)) {
    const def = blockDefs[node.blockDefId]
    if (!def) continue
    const behaviour = behaviourOf(def)
    if (!behaviour) {
      diagnostics.push({
        code: "unknown-model",
        severity: "warning",
        message: `${node.label}: ${def.simModel ?? "this block"} is not known to this StudioVD; it is left out.`,
        nodes: [node.id],
      })
      continue
    }
    const block: Block = {
      inst: {
        node: node.id,
        label: node.label,
        params: {
          ...paramsOf(def, node.paramValues),
          ...boundParams(def, injected.params[node.id]),
        },
        state: { ...(state[node.id] ?? {}) },
      },
      def,
      behaviour,
      nets: {},
      drivers: { ...steps[node.id] },
      firstBranch: 0,
      branches: 0,
      gains: {},
    }
    for (const p of def.ports) {
      const id = portId(node.id, p.key)
      if (index.has(id)) block.nets[p.key] = netIndex(id)
      const driver = drivers.get(id)
      if (driver !== undefined) block.drivers[p.key] = driver
      const gain = gains.get(id)
      if (gain !== undefined) block.gains[p.key] = gain
    }
    for (const g of behaviour.grounds ?? []) {
      const n = block.nets[g]
      const net = n !== undefined ? nets[n] : undefined
      if (net) net.reference = true
    }
    blocks.push(block)
  }
  for (const { id, a, b, joins } of carried) {
    const run = doc.wires?.[id]
    const [na, nb] = [netOf.get(find(parent, a)), netOf.get(find(parent, b))]
    if (run && na !== undefined && nb !== undefined)
      blocks.push(wireBlock(id, run, { a: na, b: nb }, joins))
  }
  linkSteppers(blocks)
  diagnostics.push(...groundingDiagnostics(nets, blocks, media, index))
  const joined = new Set(nets.flatMap((net, n) => (net.ports.length > 1 ? [n] : [])))
  for (const { a, b } of carried)
    for (const i of [a, b]) joined.add(netOf.get(find(parent, i)) ?? -1)
  for (const block of blocks) {
    const fluid: Record<string, Medium> = {}
    for (const [key, n] of Object.entries(block.nets)) {
      const medium = nets[n]?.medium
      if (medium) fluid[key] = medium
    }
    block.inst.media = fluid
    block.inst.wired = new Set(
      Object.keys(block.nets).filter((k) => joined.has(block.nets[k] ?? -1))
    )
  }

  let unknowns = 0
  for (const net of nets) if (!net.reference) net.unknown = unknowns++
  for (const block of blocks) {
    block.firstBranch = unknowns
    block.branches = block.behaviour.branches?.(block.inst) ?? 0
    unknowns += block.branches
  }
  return { nets, blocks, unknowns, diagnostics }
}
