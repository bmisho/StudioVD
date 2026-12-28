import { describe, expect, it } from "vitest"
import type { Binding, BindingId, MateId, NodeId } from "@/core/schema"
import { anchor, mate, part } from "@/core/assembly/testing/mateFixtures"
import { schematic } from "./engine/testing"
import { simulate } from "./engine/simulate"
import { NOTHING_INJECTED } from "./engine/types"
import { drivenJoints, liveCircuit, withoutDoubleGravity } from "./live"

const position = (id: string, mate: MateId, node: NodeId): Binding => ({
  id: id as BindingId,
  from: { kind: "mateCoordinate", mate },
  to: { kind: "input", node, port: "position" },
  scale: 1,
  offset: 0,
})

function tied() {
  const [base, arm] = [part("base"), part("arm")]
  const hinge = mate(anchor(base, [0, 0, 0]), anchor(arm, [0, 0, 0]), "revolute")
  const b = schematic()
  const [one, two] = [b.block("mechanical.joint@1"), b.block("mechanical.joint@1")]
  const load = b.block("mechanical.load@1")
  const slide = b.block("mechanical.slide@1")
  const doc = { ...b.doc, mates: { [hinge.id]: hinge } }
  return { doc, hinge, one, two, load, slide }
}

describe("the circuit and the joints it moves (PLAN 24)", () => {
  it("a mate has one driver, and a hinge is not driven by a slide block", () => {
    const { doc, hinge, one, two, slide } = tied()
    doc.bindings = Object.fromEntries(
      [slide, one, two].map((node, i) => [String(i), position(String(i), hinge.id, node)])
    )
    expect(drivenJoints(doc)).toEqual({ [one]: hinge.id })
  })

  it("leaves gravity on a driven joint to the parts, and other loads as they were", () => {
    const { doc, hinge, one, load } = tied()
    const gravity: Binding = {
      ...position("g", hinge.id, load),
      from: { kind: "gravityLoad", mate: hinge.id },
      to: { kind: "param", node: load, param: "torque" },
    }
    doc.bindings = { g: gravity } as typeof doc.bindings
    expect(Object.keys(withoutDoubleGravity(doc).bindings)).toEqual(["g"])
    doc.bindings = { g: gravity, p: position("p", hinge.id, one) } as typeof doc.bindings
    expect(Object.keys(withoutDoubleGravity(doc).bindings)).toEqual(["p"])
  })

  it("a servo only holds in a steady solve, and turns to its pulse with the power on", () => {
    const b = schematic()
    const v = b.block("electrical.battery@1", { emf: 5, rInternal: 0 })
    const g = b.block("electrical.ground@1")
    const f = b.block("mechanical.groundRotational@1")
    const servo = b.block("electromech.servo@1", { speed: 4 })
    const cmd = b.block("data.constant@1", { value: 0.0025 })
    const joint = b.block("mechanical.joint@1")
    b.wire(cmd, "out", servo, "command")
    b.wire(v, "pos", servo, "pos")
    b.wire(v, "neg", servo, "neg")
    b.wire(v, "neg", g, "gnd")
    b.wire(servo, "frame", f, "frame")
    b.wire(joint, "frame", f, "frame")
    b.wire(servo, "shaft", joint, "axis")
    expect(simulate(b.doc).ports[`${joint}/axis`]?.effort).toBeCloseTo(0, 9)
    const circuit = liveCircuit(() => b.doc)
    // A light joint at rest: 1 rad/s for each 1/100 N·m, so 4 rad/s takes 0.04 N·m.
    const flows = circuit.step({ [joint]: { free: 0, give: { [joint]: 100 } } }, 0.01, NOTHING_INJECTED) // prettier-ignore
    expect(circuit.last()?.ports[`${joint}/axis`]?.effort).toBeCloseTo(4, 6)
    expect(flows[joint]).toBeCloseTo(0.04, 6)
  })

  it("a step that does not solve puts nothing on the joints", () => {
    const b = schematic()
    const f = b.block("mechanical.groundRotational@1")
    const joint = b.block("mechanical.joint@1")
    b.wire(joint, "axis", f, "frame")
    b.wire(joint, "frame", f, "frame")
    const circuit = liveCircuit(() => b.doc)
    const motion = { [joint]: { free: 3, give: { [joint]: 0 } } }
    expect(circuit.step(motion, 0.01, NOTHING_INJECTED)).toEqual({})
  })
})
