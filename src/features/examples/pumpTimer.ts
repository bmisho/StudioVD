import type { NodeId } from "@/core/schema"
import { setLogic, setPin, starterChip, type ChipDraft } from "@/core/sim/chip/draft"
import { useDocumentStore } from "@/store/document/documentStore"

/** How long the example's pump runs and rests, s: a quarter of an hour in every hour. */
export const PUMP_ON = 15 * 60
export const PUMP_OFF = 45 * 60

const seconds = (key: string, name: string, value: number) => ({
  key,
  name,
  unit: "s",
  kind: "number" as const,
  default: value,
  min: 1,
})

/** A cycle timer made as the chip maker makes chips: 12 V in, an output to switch with. */
function timerChip(): ChipDraft {
  const start = starterChip()
  const draft: ChipDraft = {
    ...start,
    name: "Pump timer",
    ports: start.ports.filter((p) => p.key !== "IN"),
    params: [seconds("ON", "Pump on for", PUMP_ON), seconds("OFF", "Pump off for", PUMP_OFF)],
    // Without a Time run nothing cycles: the pump runs, so the tray's sizing has its inflow.
    behaviour: "OUT = dt > 0 ? (time + dt / 1000) % (ON + OFF) < ON : true",
    chip: {
      ...start.chip,
      pins: Object.fromEntries(Object.entries(start.chip.pins).filter(([key]) => key !== "IN")),
    },
  }
  const powered = setPin(draft, "VCC", { kind: "power", vMin: 9, vMax: 15, iq: 0.005 })
  return setLogic(powered, { kind: "program" })
}

/** Adds the timer block to the open document. */
export function pumpTimer(x: number, y: number): NodeId {
  const made = useDocumentStore.getState().createChip(timerChip(), { x, y })
  if ("refused" in made) throw new Error(`The pump timer was refused: ${made.refused}`)
  return made.node
}
