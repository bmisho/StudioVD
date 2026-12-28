import RAPIER from "@dimforge/rapier3d-compat"
import { beforeAll, beforeEach, expect, it, vi } from "vitest"
import { prepareGenerated } from "@/core/generators/prepare"
import { findGenerator } from "@/core/generators/registry"
import { physicsModelFromDocument } from "@/core/physics/physicsModel"
import { checkIntegrity, type GeneratorParams } from "@/core/schema"
import { hasDrivenJoint } from "@/core/sim/live"
import { buildPhysicsScene } from "@/features/physics/buildPhysicsScene"
import { readJoint } from "@/features/physics/jointState"
import { configureWorld } from "@/features/physics/physicsConfig"
import { beforePhysicsStep } from "@/features/physics/physicsStep"
import { powerRun } from "@/features/physics/powerRun"
import { ok } from "@/lib/tauri/result"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { resetStores } from "@/test/resetStores"
import { servoArm } from "./servoArm"

vi.mock("@/features/library/generatorClient", () => ({
  generateComponent: (id: string, major: number, params: GeneratorParams) => {
    const generator = findGenerator(id, major)
    if (!generator) throw new Error(`no ${id}`)
    return prepareGenerated(generator, params)
  },
}))
vi.mock("@/lib/tauri/files", () => ({ writeAsset: () => Promise.resolve(ok(true)) }))

beforeAll(() => RAPIER.init())
beforeEach(resetStores)

it("the example's program swings the arm between its two poses, showing the currents", async () => {
  await servoArm()
  const { doc } = useDocumentStore.getState()
  expect(checkIntegrity(doc)).toEqual([])
  expect(hasDrivenJoint(doc)).toBe(true)
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  configureWorld(world)
  const model = physicsModelFromDocument(doc)
  const scene = buildPhysicsScene(RAPIER, world, model, undefined, { powered: true })
  const power = powerRun(scene)
  const angles = (seconds: number) => {
    for (let i = 0; i < seconds * 120; i++) {
      beforePhysicsStep(scene, null, { power })
      world.step()
      for (const j of scene.joints) readJoint(j)
    }
    return scene.joints.map(readJoint)
  }
  // 1.9 ms and 1.1 ms of 0.5..2.5 ms over 180°: +36° and −36°.
  const [s1 = 0, e1 = 0] = angles(1.9)
  expect(s1).toBeCloseTo(0.2 * Math.PI, 1)
  expect(e1).toBeCloseTo(-0.2 * Math.PI, 1)
  const [s2 = 0, e2 = 0] = angles(2)
  expect(s2).toBeCloseTo(-0.15 * Math.PI, 1)
  expect(e2).toBeCloseTo(0.2 * Math.PI, 1)
  const { result } = useSimulationStore.getState()
  expect(result?.converged).toBe(true)
  expect(result?.diagnostics).toEqual([])
}, 30_000)
