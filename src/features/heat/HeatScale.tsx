import { Button } from "@/components/ui/button"
import { heatScale, useHeatStore, type HeatRun } from "@/store/session/heatStore"

const CASES = [
  { view: "now", label: "Now" },
  { view: "worst", label: "At worst" },
  { view: null, label: "Off" },
] as const

/** Which case colours the 3D view, and the scale it is coloured on. */
export function HeatScale({ run }: { run: HeatRun }) {
  const view = useHeatStore((s) => s.view)
  const [low, high] = heatScale(run)
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label="Colour the parts" className="flex items-center gap-1">
        <span className="mr-auto text-muted-foreground">Colour the parts</span>
        {CASES.map((c) => (
          <Button
            key={c.label}
            variant="outline"
            size="sm"
            className="h-6 px-2 text-xs aria-pressed:bg-accent aria-pressed:text-accent-foreground"
            aria-pressed={view === c.view}
            onClick={() => useHeatStore.setState({ view: c.view })}
          >
            {c.label}
          </Button>
        ))}
      </div>
      {view && (
        <div className="flex items-center gap-1.5 tabular-nums">
          {Math.round(low)} °C
          <div
            aria-hidden
            className="h-2 flex-1 rounded-sm bg-linear-to-r from-(--sim-cool) to-(--sim-hot)"
          />
          {Math.round(high)} °C
        </div>
      )}
    </div>
  )
}
