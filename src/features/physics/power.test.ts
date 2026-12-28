import RAPIER from "@dimforge/rapier3d-compat"
import { beforeAll, describe, expect, it } from "vitest"
import { schematic } from "@/core/sim/engine/testing"
import { NOTHING_INJECTED } from "@/core/sim/engine/types"
import { liveCircuit } from "@/core/sim/live"
import type { Vec3 } from "@/core/schema"
import { length, sub } from "@/core/math/vec3"
import { jointPointsNow, jointRate } from "./jointState"
import { mechanism } from "./testing/mechanism"

beforeAll(() => RAPIER.init())

/** A 100 mm arm, hinged at its end (z axis) to a grounded block. */
function arm(gravity: Vec3) {
  const m = mechanism()
  m.doc.simulation.gravity = gravity
  const base = m.box("base", [5, 5, 5], [0, 0, -20], { grounded: true })
  const lever = m.box("arm", [50, 5, 5], [50, 0, 0])
  const hinge = m.mate(m.anchor(base, [0, 0, 0]), m.anchor(lever, [0, 0, 0]), "revolute")
  const sim = m.sim(RAPIER, undefined, { powered: true })
  const body = sim.scene.bodies.get(lever.id)
  if (!body) throw new Error("no arm")
  return { hinge, sim, kg: body.body.mass() }
}

/** Joint block "axis" driven by whatever `build` makes. */
function powered(
  rig: ReturnType<typeof arm>,
  build: (b: ReturnType<typeof schematic>, joint: ReturnType<typeof b.block>) => void
) {
  const b = schematic()
  const joint = b.block("mechanical.joint@1")
  const frame = b.block("mechanical.groundRotational@1")
  b.wire(joint, "frame", frame, "frame")
  build(b, joint)
  const circuit = liveCircuit(() => b.doc)
  rig.sim.power({ [joint]: rig.hinge.id }, (joints, dt) =>
    circuit.step(joints, dt, NOTHING_INJECTED)
  )
  const speed = () => circuit.last()?.ports[`${joint}/axis`]?.effort ?? NaN
  const torque = () => circuit.last()?.ports[`${joint}/axis`]?.flow ?? NaN
  return { circuit, speed, torque }
}

const motorOn = (volts: number, params: Record<string, number>) =>
  function (b: ReturnType<typeof schematic>, joint: ReturnType<typeof b.block>) {
    const v = b.block("electrical.battery@1", { emf: volts, rInternal: 0 })
    const g = b.block("electrical.ground@1")
    const f = b.block("mechanical.groundRotational@1")
    const motor = b.block("electromech.dcMotor@1", params)
    b.wire(v, "pos", motor, "pos")
    b.wire(v, "neg", motor, "neg")
    b.wire(v, "neg", g, "gnd")
    b.wire(motor, "shaft", joint, "axis")
    b.wire(motor, "frame", f, "frame")
  }

function servoOn(pulse: number, params: Record<string, number> = {}) {
  return (b: ReturnType<typeof schematic>, joint: ReturnType<typeof b.block>) => {
    const v = b.block("electrical.battery@1", { emf: 5, rInternal: 0 })
    const g = b.block("electrical.ground@1")
    const f = b.block("mechanical.groundRotational@1")
    const servo = b.block("electromech.servo@1", params)
    const cmd = b.block("data.constant@1", { value: pulse })
    b.wire(cmd, "out", servo, "command")
    b.wire(v, "pos", servo, "pos")
    b.wire(v, "neg", servo, "neg")
    b.wire(v, "neg", g, "gnd")
    b.wire(servo, "shaft", joint, "axis")
    b.wire(servo, "frame", f, "frame")
  }
}

const dist = (a: Vec3, b: Vec3) => length(sub(a, b))
const G: Vec3 = [0, -9.81, 0]

describe("power on (Phase 24)", () => {
  it("a hinged arm nothing holds swings down, and a loose part stays where it is", () => {
    const rig = arm(G)
    powered(rig, () => undefined)
    rig.sim.step(rig.sim.seconds(0.1))
    // Uniform rod: α = 3g / 2L (the box is a little stubbier) = 147 rad/s²; ½αt² = 0.73 rad.
    expect(rig.sim.coordinate(rig.hinge)).toBeLessThan(-0.6)
    expect(rig.sim.coordinate(rig.hinge)).toBeGreaterThan(-0.8)
  })

  it("a DC motor runs the arm up to its no-load speed, V / ke", () => {
    const rig = arm([0, 0, 0])
    const { speed } = powered(rig, motorOn(6, { kt: 0.2, ke: 0.2, resistance: 2 }))
    rig.sim.step(rig.sim.seconds(1))
    expect(speed()).toBeGreaterThan(29)
    expect(speed()).toBeLessThan(30.001)
  })

  it("a motor too weak for the arm hangs it where kt·V/R balances its weight", () => {
    const rig = arm(G)
    const { torque } = powered(rig, motorOn(6, { kt: 0.01, ke: 0.01, resistance: 2 }))
    rig.sim.step(rig.sim.seconds(20))
    const weight = rig.kg * 9.81 * 0.05
    const angle = rig.sim.coordinate(rig.hinge)
    expect(torque()).toBeCloseTo(0.03, 3)
    expect(weight * Math.cos(angle)).toBeCloseTo(0.03, 2)
  })

  it("a servo takes the arm to its command and holds it there against gravity", () => {
    const rig = arm(G)
    const { torque } = powered(rig, servoOn(0.002, { stallTorque: 2 }))
    rig.sim.step(rig.sim.seconds(1.5))
    // 2 ms of 0.5..2.5 ms over 180° is 45° past the middle.
    expect(rig.sim.coordinate(rig.hinge)).toBeCloseTo(Math.PI / 4, 1)
    expect(torque()).toBeCloseTo(rig.kg * 9.81 * 0.05 * Math.cos(Math.PI / 4), 2)
    // Still, not chattering.
    const angles: number[] = []
    rig.sim.step(60, () => angles.push(rig.sim.coordinate(rig.hinge)))
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(1e-3)
  })

  it("a servo too weak for the arm is pulled down", () => {
    const rig = arm(G)
    powered(rig, servoOn(0.0015, { stallTorque: 0.01 }))
    rig.sim.step(rig.sim.seconds(1))
    expect(rig.sim.coordinate(rig.hinge)).toBeLessThan(-0.5)
  })

  it("what a contact holds back stays held: a motor at a stop stalls instead of shaking", () => {
    const m = mechanism()
    m.doc.simulation.gravity = [0, 0, 0]
    const base = m.box("base", [5, 5, 5], [0, 0, -20], { grounded: true })
    const lever = m.box("arm", [50, 5, 5], [50, 0, 0])
    m.box("stop", [5, 5, 5], [90, 25, 0], { grounded: true })
    const hinge = m.mate(m.anchor(base, [0, 0, 0]), m.anchor(lever, [0, 0, 0]), "revolute")
    const rig = { hinge, sim: m.sim(RAPIER, undefined, { powered: true }), kg: 0 }
    const { torque } = powered(rig, motorOn(6, { kt: 0.02, ke: 0.02, resistance: 2 }))
    rig.sim.step(rig.sim.seconds(1))
    const angles: number[] = []
    rig.sim.step(60, () => angles.push(rig.sim.coordinate(rig.hinge)))
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(2e-3)
    expect(angles[0]).toBeLessThan(0.2)
    // Stall torque: kt·V/R.
    expect(torque()).toBeCloseTo(0.06, 3)
  })

  it("a motor through a gearbox carries what it could not on its own", () => {
    const rig = arm(G)
    powered(rig, (b, joint) => {
      const gear = b.block("mechanical.gear@1", { ratio: 100, efficiency: 1 })
      const f = b.block("mechanical.groundRotational@1")
      const v = b.block("electrical.battery@1", { emf: 6, rInternal: 0 })
      const g = b.block("electrical.ground@1")
      const motor = b.block("electromech.dcMotor@1", { kt: 0.005, ke: 0.005, resistance: 5 })
      b.wire(v, "pos", motor, "pos")
      b.wire(v, "neg", motor, "neg")
      b.wire(v, "neg", g, "gnd")
      b.wire(motor, "shaft", gear, "input")
      b.wire(gear, "output", joint, "axis")
      b.wire(motor, "frame", f, "frame")
      b.wire(gear, "frame", f, "frame")
    })
    const speeds: number[] = []
    let last = 0
    rig.sim.step(240, () => {
      const now = rig.sim.coordinate(rig.hinge)
      speeds.push((now - last) * 120)
      last = now
    })
    // No load: 6 / (0.005·100) = 12 rad/s; the arm's weight takes at most a tenth off or on.
    const run = speeds.slice(60)
    expect(Math.min(...run)).toBeGreaterThan(10.8)
    expect(Math.max(...run)).toBeLessThan(13.2)
  })

  it("two servos on one arm both go to their places, and the hinges stay together", () => {
    const m = mechanism()
    m.doc.simulation.gravity = G
    const base = m.box("base", [5, 5, 5], [0, 0, -20], { grounded: true })
    const upper = m.box("upper", [50, 5, 5], [50, 0, 0])
    const lower = m.box("lower", [40, 5, 5], [140, 0, 15])
    const shoulder = m.mate(m.anchor(base, [0, 0, 0]), m.anchor(upper, [0, 0, 0]), "revolute")
    const elbow = m.mate(m.anchor(upper, [100, 0, 8]), m.anchor(lower, [100, 0, 8]), "revolute")
    const sim = m.sim(RAPIER, undefined, { powered: true })
    const b = schematic()
    const joints = [shoulder, elbow].map((mate, i) => {
      const joint = b.block("mechanical.joint@1")
      const frame = b.block("mechanical.groundRotational@1")
      b.wire(joint, "frame", frame, "frame")
      servoOn(i === 0 ? 0.002 : 0.001, { stallTorque: 3 })(b, joint)
      return [joint, mate.id] as const
    })
    const circuit = liveCircuit(() => b.doc)
    sim.power(Object.fromEntries(joints), (j, dt) => circuit.step(j, dt, NOTHING_INJECTED))
    sim.step(sim.seconds(2))
    expect(sim.coordinate(shoulder)).toBeCloseTo(Math.PI / 4, 1)
    expect(sim.coordinate(elbow)).toBeCloseTo(-Math.PI / 4, 1)
    const gap = Math.max(...sim.scene.joints.map((j) => dist(...jointPointsNow(j))))
    expect(gap).toBeLessThan(0.1)
    const speeds: number[] = []
    sim.step(60, () => speeds.push(...sim.scene.joints.map((j) => Math.abs(jointRate(j)))))
    expect(Math.max(...speeds)).toBeLessThan(0.01)
  })

  it("a servo turns a gear pair with a heavy wheel on it, without swinging past", () => {
    const m = mechanism()
    m.doc.simulation.gravity = [0, 0, 0]
    const base = m.box("base", [5, 5, 5], [0, 0, -20], { grounded: true })
    const small = m.box("small", [5, 5, 5], [0, 0, 0])
    const big = m.box("big", [60, 60, 10], [100, 0, 0])
    const input = m.mate(m.anchor(base, [0, 0, 0]), m.anchor(small, [0, 0, 0]), "revolute")
    const output = m.mate(m.anchor(base, [100, 0, 0]), m.anchor(big, [100, 0, 0]), "revolute")
    m.couple(input, output, "gear", -0.5)
    const sim = m.sim(RAPIER, undefined, { powered: true })
    powered({ hinge: input, sim, kg: 0 }, servoOn(0.002, { stallTorque: 5 }))
    let most = 0
    sim.step(sim.seconds(1.5), () => (most = Math.max(most, sim.coordinate(input))))
    expect(sim.coordinate(input)).toBeCloseTo(Math.PI / 4, 1)
    expect(sim.coordinate(output)).toBeCloseTo(-Math.PI / 8, 1)
    expect(most).toBeLessThan(Math.PI / 4 + 0.1)
  })

  it("a motor lifts a carriage on a lead screw at lead × speed", () => {
    const m = mechanism()
    m.doc.simulation.gravity = G
    const base = m.box("base", [5, 5, 5], [0, 0, -20], { grounded: true })
    const cart = m.box("cart", [20, 20, 5], [0, 0, 0])
    const up: Vec3 = [0, 1, 0]
    const slide = m.mate(m.anchor(base, [0, 0, 0], up), m.anchor(cart, [0, 0, 0], up), "prismatic")
    const sim = m.sim(RAPIER, undefined, { powered: true })
    const b = schematic()
    const joint = b.block("mechanical.slide@1")
    const still = b.block("mechanical.groundTranslational@1")
    const f = b.block("mechanical.groundRotational@1")
    const screw = b.block("mechanical.leadScrew@1", { lead: 0.008, efficiency: 1 })
    const v = b.block("electrical.battery@1", { emf: 6, rInternal: 0 })
    const g = b.block("electrical.ground@1")
    const motor = b.block("electromech.dcMotor@1", { kt: 0.1, ke: 0.1, resistance: 2 })
    b.wire(v, "pos", motor, "pos")
    b.wire(v, "neg", motor, "neg")
    b.wire(v, "neg", g, "gnd")
    b.wire(motor, "shaft", screw, "screw")
    b.wire(motor, "frame", f, "frame")
    b.wire(screw, "frame", f, "frame")
    b.wire(screw, "nut", joint, "axis")
    b.wire(screw, "body", still, "frame")
    b.wire(joint, "frame", still, "frame")
    const circuit = liveCircuit(() => b.doc)
    sim.power({ [joint]: slide.id }, (j, dt) => circuit.step(j, dt, NOTHING_INJECTED))
    sim.step(sim.seconds(1))
    // 60 rad/s × 8 mm / 2π = 76.4 mm/s; the cart's weight costs well under 1 % of it.
    expect(sim.coordinate(slide)).toBeGreaterThan(74)
    expect(sim.coordinate(slide)).toBeLessThan(77)
  })

  it("a four-joint arm comes to rest at its four commands", () => {
    const m = mechanism()
    m.doc.simulation.gravity = G
    let last = m.box("base", [5, 5, 5], [0, 0, -20], { grounded: true })
    const pulses = [0.0018, 0.0012, 0.0019, 0.0011]
    const b = schematic()
    const mates = pulses.map((pulse, i) => {
      const link = m.box(`link ${i}`, [40, 5, 5], [40 + 80 * i, 0, 12 * i])
      const at: Vec3 = [80 * i, 0, 0]
      const hinge = m.mate(m.anchor(last, at), m.anchor(link, at), "revolute")
      last = link
      const joint = b.block("mechanical.joint@1")
      const frame = b.block("mechanical.groundRotational@1")
      b.wire(joint, "frame", frame, "frame")
      servoOn(pulse, { stallTorque: 5 })(b, joint)
      return { hinge, joint, angle: ((pulse - 0.0005) / 0.002 - 0.5) * Math.PI }
    })
    const sim = m.sim(RAPIER, undefined, { powered: true })
    const circuit = liveCircuit(() => b.doc)
    sim.power(Object.fromEntries(mates.map((x) => [x.joint, x.hinge.id])), (j, dt) =>
      circuit.step(j, dt, NOTHING_INJECTED)
    )
    sim.step(sim.seconds(3))
    for (const x of mates) expect(sim.coordinate(x.hinge)).toBeCloseTo(x.angle, 1)
    const speeds: number[] = []
    sim.step(60, () => speeds.push(...sim.scene.joints.map((j) => Math.abs(jointRate(j)))))
    expect(Math.max(...speeds)).toBeLessThan(0.02)
  })

  it("a motor drives a four-bar linkage round without tearing it apart", () => {
    const m = mechanism()
    m.doc.simulation.gravity = G
    const base = m.box("base", [5, 5, 5], [0, -40, -40], { grounded: true })
    const crank = m.box("crank", [3, 15, 3], [0, 15, 0])
    const rod = m.box("rod", [50, 3, 3], [50, 30, 10])
    const rocker = m.box("rocker", [3, 40, 3], [100, -10, 20])
    const drive = m.mate(m.anchor(base, [0, 0, 0]), m.anchor(crank, [0, 0, 0]), "revolute")
    m.mate(m.anchor(crank, [0, 30, 5]), m.anchor(rod, [0, 30, 5]), "revolute")
    m.mate(m.anchor(rod, [100, 30, 15]), m.anchor(rocker, [100, 30, 15]), "revolute")
    m.mate(m.anchor(base, [100, -50, 15]), m.anchor(rocker, [100, -50, 15]), "revolute")
    const rig = { hinge: drive, sim: m.sim(RAPIER, undefined, { powered: true }), kg: 0 }
    powered(rig, motorOn(6, { kt: 0.5, ke: 0.5, resistance: 1 }))
    let gap = 0
    rig.sim.step(rig.sim.seconds(2), () => {
      gap = Math.max(gap, ...rig.sim.scene.joints.map((j) => dist(...jointPointsNow(j))))
    })
    // 12 rad/s without load: 24 rad in 2 s, less what the start and the load take.
    expect(rig.sim.coordinate(drive)).toBeGreaterThan(20)
    expect(rig.sim.coordinate(drive)).toBeLessThan(24.5)
    expect(gap).toBeLessThan(0.5)
  })
})
