import type { NodeId } from "@/core/schema"
import { flashToText } from "@/core/sim/firmware/flash"
import { parseIntelHex } from "@/core/sim/firmware/intelHex"
import servoKnob from "@/core/sim/firmware/samples/servoKnob.hex?raw"
import { useDocumentStore } from "@/store/document/documentStore"
import { anchor, block, box, mate, wire } from "./exampleKit"

/** Pins wired straight to parts; D9 stays a signal, the servo's pulse. */
const IN_CIRCUIT = ["A0", "D2", "D13"]

function board(x: number, y: number): NodeId {
  const id = block("mcu.arduinoUno@1", x, y)
  const store = useDocumentStore.getState()
  const def = store.doc.schematic.nodes[id]?.blockDefId
  const program = parseIntelHex(servoKnob)
  if (!def || !program.ok) throw new Error("The board's program could not be read.")
  const firmware = { name: "servoKnob.hex", flash: flashToText(program.flash) }
  const refused = store.setFirmware(def, firmware)
  if (refused) throw new Error(`The board's program was refused: ${refused}`)
  for (const pin of IN_CIRCUIT) store.setPinRole(def, pin, "circuit")
  return id
}

/**
 * A compiled program turns a servo to where a knob points (PLAN 25.5): its board reads the knob
 * on A0, sends the servo its pulse on D9, and lights an LED on D13 while the button on D2 is
 * pressed. With the power on, the servo swings the arm.
 */
export async function arduinoKnob(): Promise<void> {
  const post = await box("Post", [20, 80, 20], [0, 40, 0], true)
  const arm = await box("Arm", [8, 12, 100], [15, 70, 40])
  const x: [number, number, number] = [1, 0, 0]
  const y: [number, number, number] = [0, 1, 0]
  const hinge = mate(
    "revolute",
    anchor(post, "Servo", [10, 30, 0], x, y),
    anchor(arm, "Horn", [-5, 0, -40], x, y)
  )

  const supply = block("electrical.battery@1", 0, 0, { emf: 5, rInternal: 0.1 })
  const gnd = block("electrical.ground@1", 0, 512)
  const knob = block("electrical.potentiometer@1", 224, 0, { position: 0.75 })
  const uno = board(480, 0)
  const button = block("electrical.switch@1", 800, 320, { closed: false })
  const resistor = block("electrical.resistor@1", 800, 448, { resistance: 220 })
  const led = block("electrical.led@1", 1056, 448)
  const servo = block("electromech.servo@1", 800, 0)
  const axis = block("mechanical.joint@1", 1056, 0)
  const frame = block("mechanical.groundRotational@1", 1056, 128)

  wire(supply, "neg", gnd, "gnd")
  wire(supply, "pos", uno, "v5")
  wire(uno, "gnd", gnd, "gnd")
  wire(knob, "a", gnd, "gnd")
  wire(supply, "pos", knob, "b")
  wire(knob, "wiper", uno, "A0")
  wire(uno, "D2", button, "a")
  wire(button, "b", gnd, "gnd")
  wire(uno, "D13", resistor, "a")
  wire(resistor, "b", led, "anode")
  wire(led, "cathode", gnd, "gnd")
  wire(uno, "D9", servo, "command")
  wire(supply, "pos", servo, "pos")
  wire(servo, "neg", gnd, "gnd")
  wire(servo, "frame", frame, "frame")
  wire(axis, "frame", frame, "frame")
  wire(servo, "shaft", axis, "axis")
  useDocumentStore.getState().setBlockJoint(axis, hinge)
}
