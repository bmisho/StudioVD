import { flashToText } from "@/core/sim/firmware/flash"
import { parseIntelHex } from "@/core/sim/firmware/intelHex"
import program from "@/core/sim/firmware/samples/turntable.hex?raw"
import { useDocumentStore } from "@/store/document/documentStore"
import { anchor, block, box, mate, wire } from "./exampleKit"

/**
 * A stepper turns a turntable (PLAN 26.3): a compiled program sends 1600 step pulses for half a
 * turn, rests, and goes back. Too heavy a table, or too little current, and it loses steps.
 */
export async function turntable(): Promise<void> {
  const base = await box("Base", [60, 40, 60], [0, 20, 0], true)
  const table = await box("Table", [140, 6, 60], [0, 45, 0])
  const up: [number, number, number] = [0, 1, 0]
  const x: [number, number, number] = [1, 0, 0]
  const hinge = mate(
    "revolute",
    anchor(base, "Motor shaft", [0, 20, 0], up, x),
    anchor(table, "Hub", [0, -5, 0], up, x)
  )

  const supply = block("electrical.battery@1", 0, 0, { emf: 12, rInternal: 0.1 })
  const gnd = block("electrical.ground@1", 0, 384)
  const uno = block("mcu.arduinoUno@1", 224, 0)
  const store = useDocumentStore.getState()
  const def = store.doc.schematic.nodes[uno]?.blockDefId
  const hex = parseIntelHex(program)
  if (!def || !hex.ok) throw new Error("The board's program could not be read.")
  const refused = store.setFirmware(def, { name: "turntable.hex", flash: flashToText(hex.flash) })
  if (refused) throw new Error(`The board's program was refused: ${refused}`)
  const driver = block("driver.stepper@1", 544, 0, { currentLimit: 1.5, enableLow: true })
  const motor = block("electromech.stepper@1", 832, 0)
  const axis = block("mechanical.joint@1", 1088, 0)
  const frame = block("mechanical.groundRotational@1", 1088, 160)

  wire(supply, "neg", gnd, "gnd")
  wire(supply, "pos", uno, "vin")
  wire(uno, "gnd", gnd, "gnd")
  wire(supply, "pos", driver, "vm")
  wire(driver, "gnd", gnd, "gnd")
  wire(uno, "D2", driver, "step")
  wire(uno, "D5", driver, "dir")
  wire(uno, "D8", driver, "enable")
  for (const coil of ["aPos", "aNeg", "bPos", "bNeg"]) wire(driver, coil, motor, coil)
  wire(motor, "frame", frame, "frame")
  wire(axis, "frame", frame, "frame")
  wire(motor, "shaft", axis, "axis")
  useDocumentStore.getState().setBlockJoint(axis, hinge)
}
