import type { SceneDocument } from "@/core/schema"
import type { SimResult } from "./results"
import { simulate } from "./simulate"
import { NOTHING_INJECTED, type Injected } from "./types"

type Doc = Pick<SceneDocument, "schematic" | "simulation">

/** Longest run and finest step a time run accepts (a run is solves, one per step). */
export const TIME_RUN_LIMITS = { maxSteps: 200_000, maxSamples: 4000, minDt: 1e-4 } as const

export interface TimeRunOptions {
  /** How long to run, s. */
  duration: number
  /** The solver's step, s. */
  dt: number
  /** Keep a sample about this often, s (at least every step; at most `maxSamples` kept). */
  sampleEvery: number
  injected?: Injected
}

export interface TimeRun {
  /** The time of each sample, s; the first is 0. */
  times: number[]
  /** The operating point at each sample (readouts, flows, memories). */
  samples: SimResult[]
  /** False when a step failed to solve: the run stops there. */
  completed: boolean
}

/**
 * A time run (Phase 17): the steady solver stepped from the document's starting state, each
 * block carrying its memory (`advance`) from one step to the next. Deterministic: the same
 * document and options give the same run.
 */
export function runTime(doc: Doc, options: TimeRunOptions): TimeRun {
  const dt = Math.max(options.dt, TIME_RUN_LIMITS.minDt)
  const steps = Math.min(Math.ceil(options.duration / dt), TIME_RUN_LIMITS.maxSteps)
  const every = Math.max(
    1,
    Math.round(options.sampleEvery / dt),
    Math.ceil((steps + 1) / TIME_RUN_LIMITS.maxSamples)
  )
  const injected = options.injected ?? NOTHING_INJECTED
  const run: TimeRun = { times: [], samples: [], completed: true }
  let state: SimResult["state"] | undefined
  for (let k = 0; k <= steps; k++) {
    const time = k * dt
    const result = simulate(doc, { state, injected, clock: { time, dt } })
    if (k % every === 0 || k === steps) {
      run.times.push(time)
      run.samples.push(result)
    }
    if (!result.converged) {
      run.completed = false
      break
    }
    state = result.state
  }
  return run
}
