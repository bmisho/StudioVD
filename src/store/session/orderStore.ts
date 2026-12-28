import { create } from "zustand"
import type { Explosion } from "@/core/assembly/order/explode"
import type { FastenerTool } from "@/core/assembly/order/fasteners"
import type { AssemblyPlan } from "@/core/assembly/order/plan"
import type { AssemblyUnit } from "@/core/assembly/order/units"
import type { SceneDocument } from "@/core/schema"

// The order of assembly (PLAN 22.5): session state. The result names the document it was worked
// out from; any change to its parts or mates makes it stale.

/** The room for one fastener's tool, when it goes in. */
export interface ToolRoom {
  unit: string
  tool: FastenerTool["tool"]
  headMm: number
  /** Diameter of the widest straight tool that gets to it; Infinity when nothing is near. */
  clearMm: number
}

export interface OrderRun {
  doc: SceneDocument
  units: AssemblyUnit[]
  plan: AssemblyPlan
  explosion: Explosion
  tools: ToolRoom[]
  toolLengthMm: number
  /** Pairs of units modelled in each other. */
  fits: string[][]
  /** Parts whose mesh was not in: taken as their box. */
  boxes: number
}

/** What the 3D view shows: the parts apart by `amount` (0 to 1), all of them or up to a step. */
export interface OrderView {
  step: number | null
  amount: number
}

export interface OrderState {
  running: { progress: number } | null
  run: OrderRun | null
  view: OrderView | null
  message: string | null
  setView: (view: OrderView | null) => void
}

export const useOrderStore = create<OrderState>()((set) => ({
  running: null,
  run: null,
  view: null,
  message: null,
  setView: (view) => set({ view }),
}))

export const clearOrder = (): void =>
  useOrderStore.setState({ running: null, run: null, view: null, message: null })
