import type { HeatSources } from "@/core/sim/analysis/heatSources"
import type { PowerBudget } from "@/core/sim/analysis/powerBudget"
import type { Sweep, SweepSpec } from "@/core/sim/analysis/sweep"
import { sampleNow } from "@/features/bindings/bindingSampler"
import { solverDocument } from "./solverDocument"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import type { SimulationReply, SimulationRequest } from "@/workers/simulationProtocol"

// One-off analyses (Phase 19) of the open document, each in a worker of its own: the live
// solve keeps running, and stopping one is ending its worker.

export type Answer<T> = { ok: true; value: T } | { ok: false; message: string }

export interface Asked<T> {
  answer: Promise<Answer<T>>
  /** Stops the work; the answer then never comes. */
  cancel: () => void
}

function ask<T>(
  what: Pick<SimulationRequest, "budget" | "heat" | "sweep">,
  read: (reply: SimulationReply) => T | null
): Asked<T> {
  if (typeof Worker === "undefined")
    return {
      answer: Promise.resolve({ ok: false, message: "There is no solver here." }),
      cancel: () => undefined,
    }
  const worker = new Worker(new URL("../../workers/simulation.worker.ts", import.meta.url), {
    type: "module",
    name: "analysis",
  })
  const answer = new Promise<Answer<T>>((resolve) => {
    const done = (a: Answer<T>) => {
      worker.terminate()
      resolve(a)
    }
    worker.onmessage = (event: MessageEvent<SimulationReply>) => {
      const value = read(event.data)
      if (value !== null) done({ ok: true, value })
      else done({ ok: false, message: event.data.ok ? "No answer came back." : event.data.message })
    }
    worker.onerror = () => done({ ok: false, message: "The solver stopped with an error." })
  })
  const { doc } = useDocumentStore.getState()
  const request: SimulationRequest = {
    id: 1,
    doc: solverDocument(doc),
    state: useSimulationStore.getState().result?.state ?? {},
    injected: sampleNow(),
    ...what,
  }
  worker.postMessage(request)
  return { answer, cancel: () => worker.terminate() }
}

/** The power budget now and with every motor and servo stalled (PLAN 19.5). */
export const askBudget = (): Asked<PowerBudget> =>
  ask({ budget: true }, (r) => (r.ok && "budget" in r ? r.budget : null))

/** What each block turns into heat, now and at worst (PLAN 23.1). */
export const askHeat = (): Asked<HeatSources> =>
  ask({ heat: true }, (r) => (r.ok && "heat" in r ? r.heat : null))

/** A sweep over one or two parameters (PLAN 19.6). */
export const askSweep = (sweep: SweepSpec): Asked<Sweep> =>
  ask({ sweep }, (r) => (r.ok && "sweep" in r ? r.sweep : null))
