import { Timer } from "lucide-react"
import { useId } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import { startTimeRun } from "./timeRunService"

const finite = (text: string, fallback: number) => {
  const v = Number(text.replace(",", "."))
  return Number.isFinite(v) && v > 0 ? v : fallback
}

/**
 * Time run (Phase 17): how long to run and in what steps; the run then plays in the
 * timeline below the schematic. Tanks fill and drain, timers count; nothing in the
 * document changes.
 */
export function TimeRunButton() {
  const id = useId()
  const settings = useTimeRunStore((s) => s.settings)
  const status = useTimeRunStore((s) => s.status)
  const set = useTimeRunStore((s) => s.setSettings)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 gap-1 bg-background px-2 text-xs">
          <Timer className="size-3.5" aria-hidden />
          Time run
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-64 flex-col gap-2 p-3 text-xs">
        <p className="text-muted-foreground">
          Steps the circuit through time: tanks fill and drain, timers count. Nothing in the project
          changes.
        </p>
        <Label htmlFor={`${id}-min`} className="text-xs">
          Run for (minutes)
        </Label>
        <Input
          id={`${id}-min`}
          className="h-7 text-xs tabular-nums"
          inputMode="decimal"
          defaultValue={String(settings.duration / 60)}
          onChange={(e) => set({ duration: finite(e.target.value, 15) * 60 })}
        />
        <Label htmlFor={`${id}-dt`} className="text-xs">
          Step (seconds)
        </Label>
        <Input
          id={`${id}-dt`}
          className="h-7 text-xs tabular-nums"
          inputMode="decimal"
          defaultValue={String(settings.dt)}
          onChange={(e) => set({ dt: finite(e.target.value, 0.5) })}
        />
        <Button
          size="sm"
          className="h-7 text-xs"
          disabled={status === "running"}
          onClick={() => startTimeRun()}
        >
          {status === "running" ? "Running…" : "Run"}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
