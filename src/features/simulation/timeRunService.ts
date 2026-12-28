import { visualsOf } from "@/core/bindings/visuals"
import { sampleNow } from "@/features/bindings/bindingSampler"
import { useSimVisualStore } from "@/features/bindings/simVisualStore"
import { solverDocument } from "./solverDocument"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import type { SimulationReply, SimulationRequest } from "@/workers/simulationProtocol"
import { flowScales } from "./readouts"

// Time runs (Phase 17): solved in a worker of their own (the live solve keeps its), then
// played back: the sample at the cursor drives every readout and 3D visual.

/** About this many samples a run keeps, whatever its length. */
const SAMPLES = 600

let worker: Worker | null = null

/** Runs the open document's schematic for the store's settings. */
export function startTimeRun(): void {
  if (typeof Worker === "undefined") return
  const store = useTimeRunStore.getState()
  const { duration, dt } = store.settings
  store.started()
  worker?.terminate()
  worker = new Worker(new URL("../../workers/simulation.worker.ts", import.meta.url), {
    type: "module",
    name: "time-run",
  })
  worker.onmessage = (event: MessageEvent<SimulationReply>) => {
    const reply = event.data
    worker?.terminate()
    worker = null
    if (reply.ok && "run" in reply) useTimeRunStore.getState().finished(reply.run)
    else useTimeRunStore.getState().failed(reply.ok ? "No run came back." : reply.message)
  }
  worker.onerror = () => useTimeRunStore.getState().failed("The run stopped with an error.")
  const { doc } = useDocumentStore.getState()
  const request: SimulationRequest = {
    id: 1,
    doc: solverDocument(doc),
    state: {},
    injected: sampleNow(),
    run: { duration, dt, sampleEvery: Math.max(dt, duration / SAMPLES) },
  }
  worker.postMessage(request)
}

/** Stops a run that is still solving. */
export function cancelTimeRun(): void {
  worker?.terminate()
  worker = null
  useTimeRunStore.getState().close()
}

/** Shows the sample at the cursor wherever results show; returns the stop function. */
export function watchTimeRun(): () => void {
  let frame = 0
  let last = 0
  const show = () => {
    const { run, index } = useTimeRunStore.getState()
    const sample = run?.samples[Math.round(index)]
    if (!sample) return
    const { doc } = useDocumentStore.getState()
    useSimulationStore.getState().setResult(sample, 0, flowScales(doc, sample))
    useSimVisualStore.getState().set(visualsOf(doc, sample))
  }
  const tick = (now: number) => {
    frame = 0
    const s = useTimeRunStore.getState()
    if (!s.playing || !s.run) return
    const times = s.run.times
    const spacing = (times.at(-1) ?? 0) / Math.max(1, times.length - 1)
    const advance = last === 0 || spacing <= 0 ? 0 : ((now - last) / 1000) * (s.speed / spacing)
    last = now
    const next = s.index + advance
    if (next >= times.length - 1) {
      s.show(times.length - 1)
      s.setPlaying(false)
      return
    }
    useTimeRunStore.setState({ index: next })
    frame = requestAnimationFrame(tick)
  }
  const unsubscribe = useTimeRunStore.subscribe((s, prev) => {
    if (s.run !== prev.run || Math.round(s.index) !== Math.round(prev.index)) show()
    if (s.playing && !prev.playing) {
      last = 0
      frame = requestAnimationFrame(tick)
    }
  })
  return () => {
    unsubscribe()
    if (frame) cancelAnimationFrame(frame)
  }
}
