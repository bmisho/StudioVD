import { create } from "zustand"
import type { TimeRun } from "@/core/sim/engine/timeRun"

// A time run's playback (Phase 17; session state). The run itself (every sample's operating
// point) is kept here as one object that is replaced, never edited, so a slider move only
// changes `index`.

export type TimeRunStatus = "idle" | "running" | "ready" | "failed"

export interface TimeRunSettings {
  /** s */
  duration: number
  /** s */
  dt: number
}

export interface TimeRunState {
  status: TimeRunStatus
  settings: TimeRunSettings
  run: TimeRun | null
  /** The sample shown (fractional while playing; the nearest one is shown). */
  index: number
  playing: boolean
  /** Simulated seconds per real second while playing. */
  speed: number
  message: string | null
  setSettings: (s: Partial<TimeRunSettings>) => void
  started: () => void
  finished: (run: TimeRun) => void
  failed: (message: string) => void
  show: (index: number) => void
  setPlaying: (playing: boolean) => void
  setSpeed: (speed: number) => void
  close: () => void
}

export const DEFAULT_TIME_RUN: TimeRunSettings = { duration: 900, dt: 0.5 }

export const useTimeRunStore = create<TimeRunState>()((set, get) => ({
  status: "idle",
  settings: DEFAULT_TIME_RUN,
  run: null,
  index: 0,
  playing: false,
  speed: 60,
  message: null,
  setSettings: (s) => set({ settings: { ...get().settings, ...s } }),
  started: () => set({ status: "running", message: null, playing: false }),
  finished: (run) => set({ status: "ready", run, index: 0, playing: false }),
  failed: (message) => set({ status: "failed", message, run: null }),
  show: (index) => {
    const last = (get().run?.times.length ?? 1) - 1
    set({ index: Math.max(0, Math.min(last, index)) })
  },
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),
  close: () => set({ status: "idle", run: null, index: 0, playing: false, message: null }),
}))
