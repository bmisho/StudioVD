import { useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { NumberField } from "@/features/materials/controls/NumberField"
import { useDocumentStore } from "@/store/document/documentStore"
import { useHeatStore } from "@/store/session/heatStore"
import { HeatResults } from "./HeatResults"
import { cancelHeat, startHeat } from "./heatService"
import { useHeatRun } from "./useHeatRun"

const ROOM_C = 25

/** Heat check (PLAN 23.5), shown while nothing is selected and there are parts and blocks. */
export function HeatSection() {
  const id = useId()
  const [room, setRoom] = useState(ROOM_C)
  const any = useDocumentStore(
    (s) => Object.keys(s.doc.parts).length > 0 && Object.keys(s.doc.schematic.nodes).length > 0
  )
  const running = useHeatStore((s) => s.running)
  const message = useHeatStore((s) => s.message)
  const run = useHeatRun()
  useEffect(
    () => () => {
      cancelHeat()
      useHeatStore.setState({ view: null, message: null })
    },
    []
  )
  if (!any) return null
  return (
    <section aria-label="Heat check" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-semibold">Heat check</h3>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
          Room (°C)
        </Label>
        <NumberField
          id={id}
          className="w-20"
          value={room}
          clamp={(v) => (Number.isFinite(v) ? Math.min(Math.max(v, -40), 85) : null)}
          onChange={setRoom}
        />
      </div>
      <Button
        variant="outline"
        size="sm"
        className="h-7 self-start text-xs"
        title="How warm each component gets if the circuit stays as it is"
        onClick={running ? cancelHeat : () => void startHeat(room)}
      >
        {running ? "Cancel" : "Check heat"}
      </Button>
      <div role="status" className="text-xs empty:hidden">
        {message}
      </div>
      {run && <HeatResults run={run} />}
    </section>
  )
}
