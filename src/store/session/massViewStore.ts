import { create } from "zustand"

/** Whether the 3D view draws the centre of gravity and support polygon (PLAN 18.2; session). */
export interface MassViewState {
  showCog: boolean
  toggleCog: () => void
  setShowCog: (on: boolean) => void
}

export const useMassViewStore = create<MassViewState>()((set) => ({
  showCog: false,
  toggleCog: () => set((s) => ({ showCog: !s.showCog })),
  setShowCog: (showCog) => set({ showCog }),
}))
