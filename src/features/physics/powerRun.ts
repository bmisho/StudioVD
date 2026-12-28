import { visualsOf } from "@/core/bindings/visuals"
import type { Injected } from "@/core/sim/engine/types"
import { drivenJoints, liveCircuit, withoutDoubleGravity } from "@/core/sim/live"
import { sampleNow } from "@/features/bindings/bindingSampler"
import { useSimVisualStore } from "@/features/bindings/simVisualStore"
import { flowScales } from "@/features/simulation/readouts"
import { statusOf } from "@/features/simulation/simStatus"
import { solverDocument } from "@/features/simulation/solverDocument"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import type { PhysicsScene } from "./buildPhysicsScene"
import { createPower, type Power } from "./power"

// Power on in the app (PLAN 24.3). The circuit is solved here on the main thread, once before
// every physics step: the two need each other's answer within the step, which a worker cannot
// give. What the solve cost is in the results, like any other solve's.

/** Steps between two readings of the bindings (30 Hz), and between two showings of results. */
const SAMPLE_EVERY = 4
const SHOW_EVERY = 8

/** The circuit of the open document, tied to the joints of a run that starts now. */
export function powerRun(scene: PhysicsScene): Power {
  useTimeRunStore.getState().close() // its samples would show over the run's
  const docNow = () => useDocumentStore.getState().doc
  // One solver document per project document: working out the wires in cables takes a while.
  let from = docNow()
  let doc = solverDocument(from)
  const circuit = liveCircuit(() => {
    if (docNow() !== from) doc = solverDocument((from = docNow()))
    return doc
  })
  let injected: Injected | null = null
  let steps = 0
  const show = (ms: number) => {
    const result = circuit.last()
    if (!result) return
    useSimulationStore.getState().setResult(result, ms, flowScales(from, result))
    useSimVisualStore.getState().set(visualsOf(from, result))
    const session = useSessionStore.getState()
    const status = statusOf(result)
    if (session.simStatus !== status) session.setSimStatus(status)
  }
  return createPower(scene, drivenJoints(from), from.simulation.gravity, (joints, dt) => {
    if (!injected || steps % SAMPLE_EVERY === 0)
      injected = sampleNow(withoutDoubleGravity(docNow()))
    const start = performance.now()
    const flows = circuit.step(joints, dt, injected)
    if (steps++ % SHOW_EVERY === 0) show(performance.now() - start)
    return flows
  })
}
