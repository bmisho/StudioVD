import type { EdgeId } from "@/core/schema"
import { quantity } from "@/core/sim/format"
import { useSimulationStore } from "@/store/session/simulationStore"
import { PropertyField } from "./PropertyField"

/** What the last solve says about a schematic wire that runs in a cable (PLAN 20.6). */
export function CarriedWire({ id }: { id: EdgeId }) {
  const amps = useSimulationStore((s) => s.result?.wires[id]?.amps)
  const drop = useSimulationStore((s) => s.result?.wires[id]?.drop)
  const watts = useSimulationStore((s) => s.result?.wires[id]?.watts)
  const show = (v: number | undefined, unit: string) =>
    v === undefined ? "—" : quantity(Math.abs(v), unit)
  return (
    <>
      <PropertyField label="Current" value={show(amps, "A")} />
      <PropertyField label="Voltage lost" value={show(drop, "V")} />
      <PropertyField label="Power lost" value={show(watts, "W")} />
    </>
  )
}
