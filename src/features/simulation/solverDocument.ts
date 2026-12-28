import { wireRuns } from "@/core/connectors/cableWire"
import type { SceneDocument } from "@/core/schema"
import type { SolverDocument } from "@/workers/simulationProtocol"

/** What goes to the solver: the schematic, its settings, and the wires that run in cables. */
export const solverDocument = (doc: SceneDocument): SolverDocument => ({
  schematic: doc.schematic,
  simulation: doc.simulation,
  wires: wireRuns(doc),
})
