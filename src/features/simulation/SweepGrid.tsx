import { Check, Minus, X } from "lucide-react"
import { useState } from "react"
import type { Sweep, SweepPoint, Verdict } from "@/core/sim/analysis/sweep"
import { formatSi } from "@/core/sim/siText"
import { cn } from "@/lib/utils"

/** Never colour alone: each verdict has its mark and is named to screen readers. */
const LOOK: Record<Verdict, { icon: typeof Check; tone: string; name: string }> = {
  pass: { icon: Check, tone: "text-success", name: "Pass" },
  marginal: { icon: Minus, tone: "text-warning", name: "Marginal" },
  fail: { icon: X, tone: "text-destructive", name: "Fail" },
}

const why = (p: SweepPoint) => p.reasons.join(" ") || "Nothing over or near a limit."

/** A sweep's verdicts (PLAN 19.6): one row, or a grid with the second parameter down the side. */
export function SweepGrid({ sweep, names }: { sweep: Sweep; names: readonly string[] }) {
  const [at, setAt] = useState<number | null>(null)
  const [across, down] = sweep.spec.axes
  const rows = down?.values ?? [null]
  const count = (v: Verdict) => sweep.points.filter((p) => p.verdict === v).length
  const picked = at === null ? undefined : sweep.points[at]
  return (
    <section aria-label="Sweep results" className="flex min-w-0 flex-col gap-2 text-xs">
      <p role="status">
        {count("pass")} pass · {count("marginal")} marginal · {count("fail")} fail
      </p>
      <p className="min-h-8" aria-live="polite">
        {picked
          ? `${LOOK[picked.verdict].name} at ${picked.values.map(formatSi).join(", ")}: ${why(picked)}`
          : "Pick a point to see why."}
      </p>
      <div className="max-h-72 overflow-auto rounded-md border border-border">
        <table className="tabular-nums" aria-label="Verdicts">
          <caption className="p-1 text-left text-muted-foreground">
            Across: {names[0]}
            {down && <> · Down: {names[1]}</>}
          </caption>
          <thead className="sticky top-0 bg-surface">
            <tr>
              {down && <td />}
              {across?.values.map((v) => (
                <th key={v} scope="col" className="px-1.5 py-1 font-medium whitespace-nowrap">
                  {formatSi(v)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, j) => (
              <tr key={row ?? "only"} className="border-t border-border">
                {row !== null && (
                  <th scope="row" className="px-1.5 text-right font-medium whitespace-nowrap">
                    {formatSi(row)}
                  </th>
                )}
                {across?.values.map((v, i) => {
                  const k = i * rows.length + j
                  const point = sweep.points[k]
                  if (!point) return null
                  const look = LOOK[point.verdict]
                  return (
                    <td key={v} className="p-0.5 text-center">
                      <button
                        type="button"
                        aria-label={`${look.name} at ${point.values.map(formatSi).join(", ")}`}
                        aria-pressed={at === k}
                        title={why(point)}
                        onClick={() => setAt(k)}
                        className={cn(
                          "inline-flex size-6 items-center justify-center rounded-sm hover:bg-accent-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          look.tone,
                          at === k && "bg-accent"
                        )}
                      >
                        <look.icon className="size-3.5" aria-hidden />
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
