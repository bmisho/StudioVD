import { solverDocument } from "./solverDocument"
import { useDocumentStore } from "@/store/document/documentStore"
import { documentHistory } from "@/store/document/history"
import { useSessionStore, type SimStatus } from "@/store/session/sessionStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import type { SimulationReply, SimulationRequest } from "@/workers/simulationProtocol"
import { wireRuns } from "@/core/connectors/cableWire"
import { NO_VISUALS, visualsOf } from "@/core/bindings/visuals"
import { sampleNow } from "@/features/bindings/bindingSampler"
import { watchLiveBindings } from "@/features/bindings/liveBindings"
import { useSimVisualStore } from "@/features/bindings/simVisualStore"
import { flowScales } from "./readouts"
import { statusOf } from "./simStatus"
import { createScheduler } from "./solveScheduler"

// Keeps the operating point current (PLAN 12.8): every schematic or settings change solves
// again in the worker; edits are debounced, drags throttled to 30 Hz.

const DEBOUNCE_MS = 150
const THROTTLE_MS = 1000 / 30
/** Only a solve slower than this shows "Solving…" (it would flicker at 30 Hz otherwise). */
const SLOW_MS = 300

/** Starts solving in the background; returns the stop function. */
export function startSimulation(): () => void {
  if (typeof Worker === "undefined") return () => undefined // jsdom
  const setStatus = (s: SimStatus) => {
    if (useSessionStore.getState().simStatus !== s) useSessionStore.getState().setSimStatus(s)
  }
  let worker: Worker | null = null
  let nextId = 0
  let finish: (() => void) | null = null
  let slow: ReturnType<typeof setTimeout> | null = null
  /** Memories (relays, stalls) carried from one solve to the next. */
  let state: SimulationRequest["state"] = {}

  const settle = () => {
    if (slow !== null) clearTimeout(slow)
    slow = null
    const f = finish
    finish = null
    f?.()
  }
  const workerOf = () => {
    if (worker) return worker
    worker = new Worker(new URL("../../workers/simulation.worker.ts", import.meta.url), {
      type: "module",
      name: "simulation",
    })
    worker.onmessage = (event: MessageEvent<SimulationReply>) => {
      const reply = event.data
      if (reply.id !== nextId) return // a newer request is on its way
      // While a time run is open its samples are what the views show (Phase 17).
      if (useTimeRunStore.getState().status !== "idle") return settle()
      if (useSessionStore.getState().powered) return settle() // power on: the run's own solves
      if (reply.ok && "result" in reply) {
        state = reply.result.state
        const { doc } = useDocumentStore.getState()
        useSimulationStore
          .getState()
          .setResult(reply.result, reply.ms, flowScales(doc, reply.result))
        useSimVisualStore.getState().set(visualsOf(doc, reply.result))
        setStatus(statusOf(reply.result))
      } else setStatus("error")
      settle()
    }
    worker.onerror = () => {
      setStatus("error")
      settle()
    }
    return worker
  }

  const scheduler = createScheduler({
    debounceMs: DEBOUNCE_MS,
    throttleMs: THROTTLE_MS,
    run: (done) => {
      if (useSessionStore.getState().powered) return done()
      const { doc } = useDocumentStore.getState()
      if (Object.keys(doc.schematic.nodes).length === 0) {
        useSimulationStore.getState().setResult(null)
        useSimVisualStore.getState().set(NO_VISUALS)
        setStatus("idle")
        done()
        return
      }
      finish = done
      const id = ++nextId
      slow = setTimeout(() => setStatus("solving"), SLOW_MS)
      const request: SimulationRequest = {
        id,
        doc: solverDocument(doc),
        state,
        injected: sampleNow(),
      }
      workerOf().postMessage(request)
    },
  })
  // Poses, mates and bindings feed the solve too (PLAN 13.4).
  const unsubscribe = useDocumentStore.subscribe((s, prev) => {
    const a = s.doc
    const b = prev.doc
    const moved =
      a.bindings !== b.bindings ||
      (Object.keys(a.bindings).length > 0 &&
        (a.parts !== b.parts || a.mates !== b.mates || a.anchors !== b.anchors))
    // A cable carrying wires is part of the circuit (PLAN 20.6).
    const cabled =
      a.connectors !== b.connectors && JSON.stringify(wireRuns(a)) !== JSON.stringify(wireRuns(b))
    if (cabled || a.schematic !== b.schematic || a.simulation !== b.simulation || moved)
      scheduler.changed(documentHistory.isInGesture())
  })
  const stopLive = watchLiveBindings(() => scheduler.changed(true))
  // Closing a time run's timeline brings the live operating point back.
  const stopRun = useTimeRunStore.subscribe((s, prev) => {
    if (s.status === "idle" && prev.status !== "idle") scheduler.changed(false)
  })
  // So does switching the power off.
  const stopPower = useSessionStore.subscribe((s, prev) => {
    if (!s.powered && prev.powered) scheduler.changed(false)
  })
  scheduler.changed(false)
  return () => {
    unsubscribe()
    stopLive()
    stopRun()
    stopPower()
    scheduler.dispose()
    if (slow !== null) clearTimeout(slow)
    worker?.terminate()
  }
}
