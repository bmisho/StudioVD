import { expect, it } from "vitest"
import { simulate } from "../engine/simulate"
import { schematic } from "../engine/testing"
import { heatSources } from "./heatSources"
import { worstCase } from "./worstCase"

it("heat is what goes in less what comes out, and a battery's own loss (PLAN 23.1)", () => {
  const b = schematic()
  const bat = b.block("electrical.battery@1", { emf: 6, rInternal: 0.5 }, "Pack")
  const motor = b.block("electromech.dcMotor@1", { resistance: 2, kt: 0.01, ke: 0.01 }, "Motor")
  const load = b.block("mechanical.load@1", { torque: -0.002 })
  const gnd = b.block("electrical.ground@1")
  const frame = b.block("mechanical.groundRotational@1")
  b.wire(bat, "neg", gnd, "gnd")
  b.wire(bat, "pos", motor, "pos")
  b.wire(motor, "neg", gnd, "gnd")
  b.wire(motor, "frame", frame, "frame")
  b.wire(motor, "shaft", load, "axis")
  b.wire(load, "frame", frame, "frame")
  const now = simulate(b.doc)
  const { solved, sources } = heatSources(b.doc, now, worstCase(b.doc, now).result)
  expect(solved).toBe(true)
  const of = (node: string) => sources.find((s) => s.node === node)
  // Now 0.2 A (torque over kt): I²R in the winding, the rest turns the shaft.
  expect(of(motor)?.now).toBeCloseTo(0.2 ** 2 * 2, 5)
  expect(of(bat)?.now).toBeCloseTo(0.2 ** 2 * 0.5, 5)
  // Held still: 6 V over 2.5 Ω, all of it heat.
  expect(of(motor)?.worst).toBeCloseTo(2.4 ** 2 * 2, 4)
  expect(of(bat)?.worst).toBeCloseTo(2.4 ** 2 * 0.5, 4)
  expect(of(load)).toBeUndefined() // nothing electrical in it
})
