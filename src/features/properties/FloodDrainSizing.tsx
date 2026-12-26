import { useId, useMemo, useState } from "react"
import { Label } from "@/components/ui/label"
import type { NodeId } from "@/core/schema"
import { traySetup } from "@/core/sim/floodDrainSetup"
import { sizingRows } from "@/core/sim/floodDrainReport"
import { NumberField } from "@/features/materials/controls/NumberField"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { cn } from "@/lib/utils"

/**
 * Flood-and-drain sizing for an open tank (PLAN 17.5): from the holes and standpipes wired to
 * its bottom and the inflow the last solve put into its fill port. The targets are view state.
 */
export function FloodDrainSizing({ id }: { id: NodeId }) {
  const [minutes, setMinutes] = useState(10)
  const [holes, setHoles] = useState(2)
  const minutesId = useId()
  const holesId = useId()
  const schematic = useDocumentStore((s) => s.doc.schematic)
  const result = useSimulationStore((s) => s.result)
  const setup = useMemo(() => traySetup(schematic, id, result), [schematic, id, result])
  if (!setup) return null
  const rows = sizingRows(setup, { drainSeconds: minutes * 60, holes })
  return (
    <section aria-label="Flood and drain" className="flex flex-col gap-1">
      <h3 className="text-xs font-medium text-muted-foreground">Flood and drain</h3>
      <div className="grid grid-cols-[1fr_5rem] items-center gap-2">
        <Label htmlFor={minutesId} className="text-xs">
          Target drain time <span className="text-muted-foreground">(min)</span>
        </Label>
        <NumberField
          id={minutesId}
          value={minutes}
          clamp={(v) => (v > 0 && v <= 1440 ? v : null)}
          onChange={setMinutes}
        />
        <Label htmlFor={holesId} className="text-xs">
          Bleed holes
        </Label>
        <NumberField
          id={holesId}
          value={holes}
          clamp={(v) => (Number.isInteger(v) && v >= 1 && v <= 1000 ? v : null)}
          onChange={setHoles}
        />
      </div>
      {rows.map((r) => (
        <div key={r.label} className="flex justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{r.label}</span>
          <span className={cn("text-right tabular-nums", r.warning && "text-warning")}>
            {r.value}
          </span>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Holes drain freely below the tray; flood time takes the inflow as steady.
      </p>
    </section>
  )
}
