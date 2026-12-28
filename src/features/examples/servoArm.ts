import type { NodeId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { anchor, block, box, mate, wire } from "./exampleKit"

/** Every two seconds the arm goes to its other pose; in a steady solve it rests in the middle. */
const PROGRAM = [
  "D9 = dt > 0 ? (time % 4 < 2 ? 0.0019 : 0.0012) : 0.0015",
  "D10 = dt > 0 ? (time % 4 < 2 ? 0.0011 : 0.0019) : 0.0015",
].join("\n")

function board(x: number, y: number): NodeId {
  const store = useDocumentStore.getState()
  const id = block("mcu.arduinoUno@1", x, y)
  const def = useDocumentStore.getState().doc.schematic.nodes[id]?.blockDefId
  const refused = def ? store.updateBlockDef(def, { behaviour: PROGRAM }) : "no board"
  if (refused) throw new Error(`The board's program was refused: ${refused}`)
  return id
}

/**
 * Two servos move an arm (PLAN 24.5): a board sends each a pulse, and with the power on in test
 * mode they swing the shoulder and the elbow between two poses, lifting the arm's weight.
 */
export async function servoArm(): Promise<void> {
  const post = await box("Post", [20, 80, 20], [0, 40, 0], true)
  const upper = await box("Upper arm", [8, 12, 100], [15, 70, 40])
  const lower = await box("Lower arm", [8, 10, 90], [24, 70, 120])
  const x: [number, number, number] = [1, 0, 0]
  const y: [number, number, number] = [0, 1, 0]
  const shoulder = mate(
    "revolute",
    anchor(post, "Shoulder servo", [10, 30, 0], x, y),
    anchor(upper, "Shoulder", [-5, 0, -40], x, y)
  )
  const elbow = mate(
    "revolute",
    anchor(upper, "Elbow servo", [4, 0, 40], x, y),
    anchor(lower, "Elbow", [-5, 0, -40], x, y)
  )

  const supply = block("electrical.battery@1", 0, 0, { emf: 5, rInternal: 0.1 })
  const gnd = block("electrical.ground@1", 0, 256)
  const uno = board(224, 0)
  wire(supply, "neg", gnd, "gnd")
  wire(supply, "pos", uno, "v5")
  wire(uno, "gnd", gnd, "gnd")
  for (const [i, joint] of [shoulder, elbow].entries()) {
    const at = i * 256
    const servo = block("electromech.servo@1", 576, at)
    const axis = block("mechanical.joint@1", 832, at)
    const frame = block("mechanical.groundRotational@1", 832, at + 128)
    wire(uno, i === 0 ? "D9" : "D10", servo, "command")
    wire(supply, "pos", servo, "pos")
    wire(servo, "neg", gnd, "gnd")
    wire(servo, "frame", frame, "frame")
    wire(axis, "frame", frame, "frame")
    wire(servo, "shaft", axis, "axis")
    useDocumentStore.getState().setBlockJoint(axis, joint)
  }
}
