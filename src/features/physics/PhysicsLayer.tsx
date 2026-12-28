import { Physics } from "@react-three/rapier"
import { Suspense, useEffect, useMemo } from "react"
import { physicsModelFromDocument } from "@/core/physics/physicsModel"
import { drivenJoints } from "@/core/sim/live"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import {
  CONTACT_NATURAL_FREQUENCY,
  LENGTH_UNIT,
  PREDICTION_DISTANCE,
  SOLVER_ITERATIONS,
  TIME_STEP_S,
} from "./physicsConfig"
import { decompositions } from "./decompositionService"
import { runIdOf, stableModel } from "./physicsRun"
import { PhysicsScene } from "./PhysicsScene"
import { PhysicsStepper } from "./PhysicsStepper"

/**
 * Test mode's physics (PLAN 3.7, 3.10). Mounted only while test mode is on, so design mode
 * has no world and no stepping at all (Rapier's WASM loads on first use). The world restarts
 * from the design pose on "Reset to Design Pose" and whenever what it simulates changes
 * (key = run x model; appearance edits keep the model object, `stableModel`).
 */
export function PhysicsLayer() {
  const testMode = useSessionStore((s) => s.testMode)
  const testRun = useSessionStore((s) => s.testRun)
  const parts = useDocumentStore((s) => s.doc.parts)
  const assets = useDocumentStore((s) => s.doc.assets)
  const materials = useDocumentStore((s) => s.doc.materials)
  const anchors = useDocumentStore((s) => s.doc.anchors)
  const mates = useDocumentStore((s) => s.doc.mates)
  const couplings = useDocumentStore((s) => s.doc.couplings)
  const connectors = useDocumentStore((s) => s.doc.connectors)
  // Power on: another joint driven, or the power switched, is another run (Phase 24).
  const drive = useSessionStore((s) => s.powered)
  const driven = useDocumentStore((s) => (drive ? JSON.stringify(drivenJoints(s.doc)) : ""))
  const model = useMemo(
    () =>
      stableModel(
        physicsModelFromDocument({
          parts,
          assets,
          materials,
          anchors,
          mates,
          couplings,
          connectors,
        })
      ),
    [parts, assets, materials, anchors, mates, couplings, connectors]
  )
  // "Convex pieces" parts get their decomposition (Rust) when a run needs it.
  useEffect(() => {
    if (testMode) decompositions.ensure(model)
  }, [testMode, model])
  if (!testMode) return null

  return (
    <Suspense fallback={null}>
      <Physics
        key={`${testRun}:${runIdOf(model)}:${driven}`}
        gravity={[0, 0, 0]}
        timeStep={TIME_STEP_S}
        lengthUnit={LENGTH_UNIT}
        predictionDistance={PREDICTION_DISTANCE}
        contactNaturalFrequency={CONTACT_NATURAL_FREQUENCY}
        numSolverIterations={SOLVER_ITERATIONS}
        colliders={false}
        interpolate={false}
        // PhysicsStepper steps it: a bounded number of steps a frame.
        paused
      >
        <PhysicsStepper />
        <PhysicsScene model={model} powered={drive} />
      </Physics>
    </Suspense>
  )
}
