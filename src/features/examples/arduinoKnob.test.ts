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
import { arduinoKnob } from "./arduinoKnob"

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

it("the compiled program turns the arm to where the knob points", async () => {
  await arduinoKnob()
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
    return scene.joints.map(readJoint)[0] ?? 0
  }
  const nodes = Object.values(doc.schematic.nodes)
  const byLabel = (label: string) =>
    nodes.find((n) => n.label.startsWith(label))?.id ?? nodes[0]?.id
  const [knob, button, led, uno] = ["Potentiometer", "Switch", "LED", "Arduino"].map(byLabel)
  if (!knob || !button || !led || !uno) throw new Error("a block is missing")
  const set = useDocumentStore.getState().setNodeParam

  // The knob at 3/4 is a pulse of 1.75 ms, of 0.5 to 2.5 ms over 180°: +22.5°. At 0: −45°.
  expect(angle(1)).toBeCloseTo(Math.PI / 8, 1)
  const lit = () => useSimulationStore.getState().result?.ports[`${led}/anode`]?.flow ?? 0
  expect(lit()).toBeLessThan(1e-6)
  set(knob, "position", 0)
  set(button, "closed", true)
  expect(angle(1)).toBeCloseTo(-Math.PI / 4, 1)
  expect(lit()).toBeGreaterThan(0.01)
  const { result } = useSimulationStore.getState()
  expect(result?.diagnostics).toEqual([])
  expect(result?.state[uno]?.serial).toMatch(/knob 76\d\r\n.*knob 0\r\n$/s)
}, 30_000)
