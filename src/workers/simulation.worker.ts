/// <reference lib="webworker" />
import { simulate } from "@/core/sim/engine/simulate"
import { runTime } from "@/core/sim/engine/timeRun"
import type { SimulationReply, SimulationRequest } from "./simulationProtocol"

// The solver (PLAN 12.8): off the main thread, one request at a time; a steady solve, or a
// time run (Phase 17) stepping it.

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = (event: MessageEvent<SimulationRequest>) => {
  const { id, doc, state, injected, run } = event.data
  const start = performance.now()
  let reply: SimulationReply
  try {
    reply = run
      ? { id, ok: true, run: runTime(doc, { ...run, injected }), ms: performance.now() - start }
      : {
          id,
          ok: true,
          result: simulate(doc, { state, injected }),
          ms: performance.now() - start,
        }
  } catch (e) {
    reply = { id, ok: false, message: e instanceof Error ? e.message : String(e) }
  }
  scope.postMessage(reply)
}
