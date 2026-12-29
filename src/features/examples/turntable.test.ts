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
import { turntable } from "./turntable"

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

it("the program's steps turn the table half a turn and back, on the step", async () => {
  await turntable()
  const { doc } = useDocumentStore.getState()
  expect(checkIntegrity(doc)).toEqual([])
  expect(hasDrivenJoint(doc)).toBe(true)
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  configureWorld(world)
  const scene = buildPhysicsScene(RAPIER, world, physicsModelFromDocument(doc), undefined, {
    powered: true,
  })
  const power = powerRun(scene)
  const angle = (seconds: number) => {
    for (let i = 0; i < seconds * 120; i++) {
      beforePhysicsStep(scene, null, { power })
      world.step()
      for (const j of scene.joints) readJoint(j)
    }
    return Math.abs(scene.joints.map(readJoint)[0] ?? 0)
  }
  // Half a turn takes 0.5 s, the rest 0.25 s: resting at half a turn, then back at 0, twice over.
  const step = (1.8 * Math.PI) / 180
  for (let turn = 0; turn < 2; turn++) {
    expect(Math.abs(angle(turn === 0 ? 0.7 : 0.75) - Math.PI)).toBeLessThan(step / 2)
    expect(angle(0.75)).toBeLessThan(step / 2)
  }
  const codes = useSimulationStore.getState().result?.diagnostics.map((d) => d.code)
  expect(codes).toEqual([])
}, 30_000)
