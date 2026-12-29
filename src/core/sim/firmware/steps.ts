import type { NodeId, SceneDocument, SchematicEdge } from "@/core/schema"
import type { Rises } from "./avrBoard"
import { pinNumber } from "./boardPins"

// Step pulses of a board's program (PLAN 26.1). Thousands a second pass between two solves, so
// what goes to a stepper driver is their number, each with the level DIR had as it came: a
// change of direction within a step of the run must not cost a step.

/** What a driver's STEP input gets beside its pulse: steps with their sign, or their number. */
export const STEPS_NET = "step#net"
export const STEPS_COUNT = "step#count"

const DRIVER = "driver.stepper@1"

const countKey = (pin: string) => `${pin}#steps`
const netKey = (pin: string, dir: string) => `${pin}#steps:${dir}`

type Schematic = Pick<SceneDocument, "schematic">

/** The extra input a wire from a board's pin into a STEP drives, and the output it comes from. */
function stepWire({ schematic }: Schematic, e: SchematicEdge) {
  const defOf = (id: NodeId) => {
    const node = schematic.nodes[id]
    return node && schematic.blockDefs[node.blockDefId]
  }
  if (e.targetPort !== "step" || defOf(e.target)?.simModel !== DRIVER) return null
  if (!defOf(e.source)?.firmware) return null
  const dir = Object.values(schematic.edges).find(
    (d) => d.target === e.target && d.targetPort === "dir"
  )
  return dir?.source === e.source
    ? { input: STEPS_NET, output: netKey(e.sourcePort, dir.sourcePort) }
    : { input: STEPS_COUNT, output: countKey(e.sourcePort) }
}

/** The extra inputs of the drivers whose STEP comes from a running program, by block. */
export function stepDrivers(doc: Schematic): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  for (const e of Object.values(doc.schematic.edges)) {
    const wire = stepWire(doc, e)
    if (wire) out[e.target] = { [wire.input]: `${e.source}/${wire.output}` }
  }
  return out
}

/** The signals `stepWire` names, for a board's outputs; `text` is what `stepsText` kept. */
export function stepSignals(text: unknown, outputs: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {}
  if (typeof text !== "string") return out
  const rises = JSON.parse(text) as Record<number, Rises>
  for (const pin of outputs) {
    const r = rises[pinNumber(pin) ?? -1]
    if (!r) continue
    out[countKey(pin)] = r.count
    for (const dir of outputs)
      if (dir !== pin) out[netKey(pin, dir)] = 2 * (r.withHigh[pinNumber(dir) ?? -1] ?? 0) - r.count
  }
  return out
}

/** The rises of a step of the run as the board's `state` keeps them; null when there are none. */
export const stepsText = (rises: Record<number, Rises>): string | null =>
  Object.keys(rises).length > 0 ? JSON.stringify(rises) : null
