import type { BlockDef, BlockDefId, NodeId, ParamDef, Port } from "@/core/schema"
import { BlockDefSchema } from "@/core/schema"
import type { ChipLogic, PinSpec } from "@/core/schema/chip"
import { schematic, type Builder } from "../engine/testing"
import { compileLogic } from "./compile"

// Chips built by hand for engine tests.

export const power = (over: object = {}): PinSpec => ({
  kind: "power",
  vMin: 0,
  vMax: 100,
  iq: 0,
  ...over,
})
export const ground: PinSpec = { kind: "ground" }
export const digitalIn = (over: object = {}): PinSpec => ({
  kind: "digitalIn",
  vil: 1,
  vih: 2,
  pull: "none",
  r: 1e6,
  ...over,
})
export const digitalOut = (over: object = {}): PinSpec => ({
  kind: "digitalOut",
  drive: "pushPull",
  vHigh: 5,
  rOut: 100,
  iMax: 0,
  ...over,
})

export interface ChipParts {
  pins: Record<string, PinSpec>
  data?: Port[]
  params?: ParamDef[]
  logic?: ChipLogic
  behaviour?: string
}

/** A chip definition that passes the schema, its program compiled from its logic. */
export function chipDef({ pins, data = [], params = [], logic, behaviour }: ChipParts): BlockDef {
  const terminals = Object.keys(pins).map((key): Port => ({
    key,
    name: key,
    domain: "electrical",
    direction: "terminal",
    unit: "V",
  }))
  const def: BlockDef = {
    id: "00000000-0000-4000-9000-000000000001" as BlockDefId,
    name: "Chip",
    ports: [...terminals, ...data],
    params,
    behaviour: behaviour ?? "",
    chip: { pins, logic: logic ?? { kind: "program" } },
  }
  const compiled = compileLogic(logic ?? { kind: "program" }, def)
  if ("problem" in compiled) throw new Error(compiled.problem)
  return BlockDefSchema.parse({ ...def, ...compiled })
}

/** A schematic with one chip `U1` in it, and a 0 V ground on its GND pin. */
export function withChip(parts: ChipParts): { b: Builder; u: NodeId; gnd: NodeId } {
  const b = schematic()
  const def = chipDef(parts)
  const u = "00000000-0000-4000-9000-000000000002" as NodeId
  b.doc.schematic.blockDefs[def.id] = def
  b.doc.schematic.nodes[u] = {
    id: u,
    blockDefId: def.id,
    position: { x: 0, y: 0 },
    label: "U1",
    paramValues: {},
  }
  const gnd = b.block("electrical.ground@1")
  b.wire(u, "GND", gnd, "gnd")
  return { b, u, gnd }
}
