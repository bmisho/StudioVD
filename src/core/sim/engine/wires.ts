import type { BlockDef, BlockDefId, EdgeId, NodeId } from "@/core/schema"
import type { Block } from "./netlist"
import { num, type Behaviour } from "./types"

// Wires with a resistance (PLAN 20.6): a schematic wire is ideal unless a cable carries it;
// then it is solved as a resistor between its two ports instead of joining them in one net.

export interface WireRun {
  /** The cable it runs in. */
  cable: string
  /** The cable's name, for findings. */
  label: string
  ohms: number
  /** The most it may carry, A; 0 is not known. */
  maxAmps: number
}
export type WireRuns = Readonly<Record<EdgeId, WireRun>>

/** What a solve says about one carried wire. */
export interface WireResult {
  cable: string
  label: string
  /** From the wire's source end to its target end. */
  amps: number
  /** V lost along it, in the direction of the current. */
  drop: number
  watts: number
}

const DEF: BlockDef = {
  id: "00000000-0000-4000-8000-000000000000" as BlockDefId, // never in a document
  name: "Cable",
  simModel: "cable.wire@1",
  ports: [
    { key: "a", name: "a", domain: "electrical", direction: "terminal", unit: "V" },
    { key: "b", name: "b", domain: "electrical", direction: "terminal", unit: "V" },
  ],
  params: [],
}

/** v = R·i with the current as an unknown: exact however small the resistance is. */
const BEHAVIOUR: Behaviour = {
  branches: () => 1,
  stamp: (s, c) => {
    const [i, r] = [s.x(0), num(c, "ohms")]
    s.flow("a", i, [[{ branch: 0 }, 1]])
    s.flow("b", -i, [[{ branch: 0 }, -1]])
    s.equation(0, s.e("a") - s.e("b") - r * i, [
      [{ port: "a" }, 1],
      [{ port: "b" }, -1],
      [{ branch: 0 }, -r],
    ])
  },
  check: (c, r) => {
    const [amps, most] = [Math.abs(r.flow("a")), num(c, "maxAmps")]
    if (most <= 0 || amps <= most) return []
    return [
      {
        code: "wire-current",
        severity: "warning",
        message: `${c.label}: ${amps.toPrecision(3)} A is over the ${most.toPrecision(3)} A its wire may carry.`,
      },
    ]
  },
}

/** A carried wire as the solver's own block, between the nets of its two ports. */
export function wireBlock(
  id: EdgeId,
  run: WireRun,
  nets: { a: number; b: number },
  joins: NodeId[]
): Block {
  return {
    inst: {
      node: id as unknown as NodeId, // its key in the solve; findings name `joins` instead
      label: run.label,
      params: { ohms: run.ohms, maxAmps: run.maxAmps },
      state: {},
    },
    def: DEF,
    behaviour: BEHAVIOUR,
    nets,
    drivers: {},
    firstBranch: 0,
    branches: 0,
    gains: {},
    carried: { cable: run.cable, joins },
  }
}

/** The blocks a finding on `block` is about: itself, or what a carried wire joins. */
export const nodesOf = (block: Block): NodeId[] => block.carried?.joins ?? [block.inst.node]
