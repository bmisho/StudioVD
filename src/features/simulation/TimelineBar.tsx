import { Pause, Play, X } from "lucide-react"
import { useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import type { NodeId } from "@/core/schema"
import { tracesOf } from "@/core/sim/engine/traces"
import { clockText } from "@/core/sim/format"
import { useDocumentStore } from "@/store/document/documentStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import { cancelTimeRun } from "./timeRunService"
import { TracePlot } from "./TracePlot"

const SPEEDS = [1, 10, 60, 300] as const

/**
 * A time run's timeline (Phase 17), under the schematic: play and pause, the time scrubbed,
 * the playback speed, the values that change over the run, and Close (back to the live
 * operating point). Shown while a run solves, is open, or failed.
 */
export function TimelineBar() {
  const status = useTimeRunStore((s) => s.status)
  const run = useTimeRunStore((s) => s.run)
  const index = useTimeRunStore((s) => s.index)
  const playing = useTimeRunStore((s) => s.playing)
  const speed = useTimeRunStore((s) => s.speed)
  const message = useTimeRunStore((s) => s.message)
  const schematic = useDocumentStore((s) => s.doc.schematic)
  const traces = useMemo(() => (run ? tracesOf(run) : []), [run])
  const labels = useMemo(() => {
    const portOf = (t: (typeof traces)[number]) => {
      const node = schematic.nodes[t.node as NodeId]
      const def = node ? schematic.blockDefs[node.blockDefId] : undefined
      // What a chip's program sets a pin to (`set:OUT`): a level or duty, not the pin's volts.
      const set = t.port.startsWith("set:")
      const key = set ? t.port.slice(4) : t.port
      const port = def?.ports.find((p) => p.key === key)
      return {
        name: `${node?.label ?? "?"} ${port?.name.toLowerCase() ?? key}`,
        unit: set ? "" : (port?.unit ?? ""),
      }
    }
    return traces.map(portOf)
  }, [traces, schematic])
  if (status === "idle") return null
  const store = useTimeRunStore.getState()
  const last = (run?.times.length ?? 1) - 1
  const now = run?.times[Math.round(index)] ?? 0
  return (
    <section
      aria-label="Time run"
      className="flex flex-wrap items-center gap-2 border-t border-border bg-surface px-2 py-1.5 text-xs"
    >
      {status === "running" && <p role="status">Running the circuit through time…</p>}
      {status === "failed" && (
        <p role="alert" className="text-destructive">
          {message ?? "The run failed."}
        </p>
      )}
      {status === "ready" && run && (
        <>
          <Button
            size="icon"
            variant="outline"
            className="size-7 shrink-0"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              if (!playing && Math.round(index) >= last) store.show(0)
              store.setPlaying(!playing)
            }}
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
          <div className="flex w-56 shrink-0 flex-col gap-1">
            <Slider
              aria-label="Time"
              min={0}
              max={last}
              step={1}
              value={[Math.round(index)]}
              onValueChange={([v]) => {
                store.setPlaying(false)
                store.show(v ?? 0)
              }}
            />
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="tabular-nums text-foreground">
                {clockText(now)} / {clockText(run.times.at(-1) ?? 0)}
              </span>
              <label className="flex items-center gap-1">
                Speed
                <select
                  className="h-6 rounded-sm border border-input bg-background px-1 text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  value={speed}
                  onChange={(e) => store.setSpeed(Number(e.target.value))}
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {traces.length > 0 ? (
            <TracePlot
              traces={traces}
              names={labels.map((l) => l.name)}
              units={labels.map((l) => l.unit)}
              index={index}
              onPoint={(i) => {
                store.setPlaying(false)
                store.show(i)
              }}
            />
          ) : (
            <p className="flex-1 text-muted-foreground">Nothing changes over this run.</p>
          )}
        </>
      )}
      <Button
        size="icon"
        variant="ghost"
        className="ml-auto size-7 shrink-0"
        aria-label={status === "running" ? "Stop the run" : "Close the time run"}
        onClick={() => cancelTimeRun()}
      >
        <X className="size-3.5" />
      </Button>
    </section>
  )
}
