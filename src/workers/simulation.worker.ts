/// <reference lib="webworker" />
import { powerBudget } from "@/core/sim/analysis/powerBudget"
import { runSweep } from "@/core/sim/analysis/sweep"
import { worstCase } from "@/core/sim/analysis/worstCase"
import { simulate } from "@/core/sim/engine/simulate"
import { runTime } from "@/core/sim/engine/timeRun"
import type { SimulationReply, SimulationRequest } from "./simulationProtocol"

// The solver (PLAN 12.8): off the main thread, one request at a time; a steady solve, a time
// run (Phase 17) stepping it, or a power budget or sweep (Phase 19) repeating it.

const scope = self as unknown as DedicatedWorkerGlobalScope

function answer({ doc, state, injected, run, budget, sweep }: SimulationRequest) {
  if (run) return { run: runTime(doc, { ...run, injected }) }
  if (sweep) return { sweep: runSweep(doc, sweep, injected) }
  const result = simulate(doc, { state, injected })
  if (budget) return { budget: powerBudget(doc, result, worstCase(doc, result, { injected })) }
  return { result }
}

scope.onmessage = (event: MessageEvent<SimulationRequest>) => {
  const { id } = event.data
  const start = performance.now()
  let reply: SimulationReply
  try {
    reply = { id, ok: true, ...answer(event.data), ms: performance.now() - start }
  } catch (e) {
    reply = { id, ok: false, message: e instanceof Error ? e.message : String(e) }
  }
  scope.postMessage(reply)
}
