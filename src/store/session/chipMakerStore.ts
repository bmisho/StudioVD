import { create } from "zustand"
import type { BlockDefId } from "@/core/schema"

/** What the chip maker is open on (PLAN 17.8; session state): a new chip's place, or a chip. */
export type ChipMakerTarget = { at: { x: number; y: number } } | { def: BlockDefId }

interface ChipMakerState {
  target: ChipMakerTarget | null
  open: (target: ChipMakerTarget) => void
  close: () => void
}

export const useChipMakerStore = create<ChipMakerState>()((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}))
