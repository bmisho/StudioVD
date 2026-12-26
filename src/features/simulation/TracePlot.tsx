import { useMemo } from "react"
import type { Trace } from "@/core/sim/engine/traces"
import { signalText } from "@/core/sim/format"

/** Series colours in fixed order (validated together: CVD and normal-vision separation). */
const COLOURS = [
  "var(--primary)",
  "var(--domain-electrical)",
  "var(--domain-data)",
  "var(--domain-fluid)",
]
const [W, H] = [1000, 100]

/**
 * The run's changing values on one shared axis (Phase 17): one line each (at most four, the
 * rest folded into a count), the cursor at the sample shown, a legend reading each value
 * there. Moving the pointer over the plot moves the cursor.
 */
export function TracePlot({
  traces,
  names,
  units,
  index,
  onPoint,
}: {
  traces: readonly Trace[]
  names: readonly string[]
  units: readonly string[]
  index: number
  onPoint: (index: number) => void
}) {
  const shown = traces.slice(0, COLOURS.length)
  const [lo, hi] = useMemo(() => {
    const all = shown.flatMap((t) => t.values)
    const [a, b] = [Math.min(0, ...all), Math.max(...all)]
    return [a, b > a ? b : a + 1]
  }, [shown])
  const n = Math.max(2, shown[0]?.values.length ?? 2)
  const x = (i: number) => (i / (n - 1)) * W
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H
  const at = Math.round(index)
  return (
    <div className="flex min-w-64 flex-1 items-stretch gap-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-16 min-w-0 flex-1 cursor-crosshair rounded-sm border border-border bg-background"
        role="img"
        aria-label={`Plot of ${names.slice(0, shown.length).join(", ")} over the run`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          if (e.buttons === 0 && e.pointerType === "mouse") return
          onPoint(((e.clientX - r.left) / r.width) * (n - 1))
        }}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          onPoint(((e.clientX - r.left) / r.width) * (n - 1))
        }}
      >
        {shown.map((t, k) => (
          <polyline
            key={t.id}
            fill="none"
            stroke={COLOURS[k]}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            points={t.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
          />
        ))}
        <line
          x1={x(at)}
          x2={x(at)}
          y1={0}
          y2={H}
          stroke="var(--muted-foreground)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <ul
        className="flex w-44 shrink-0 flex-col justify-center gap-0.5 text-xs"
        aria-label="Values now"
      >
        {shown.map((t, k) => (
          <li key={t.id} className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden
              className="h-0.5 w-3 shrink-0 rounded-full"
              style={{ background: COLOURS[k] }}
            />
            <span className="min-w-0 flex-1 truncate">{names[k]}</span>
            <span className="tabular-nums">{signalText(t.values[at], units[k])}</span>
          </li>
        ))}
        {traces.length > shown.length && (
          <li className="text-muted-foreground">and {traces.length - shown.length} more</li>
        )}
      </ul>
    </div>
  )
}
