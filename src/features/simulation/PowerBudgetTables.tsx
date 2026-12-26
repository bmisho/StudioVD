import type { PowerBudget } from "@/core/sim/analysis/powerBudget"
import { hoursText, quantity } from "@/core/sim/format"

const life = (h: number | null) => (h === null ? "—" : hoursText(h))

/** A cell's two figures: as set now, and at worst. */
function Pair({ now, worst }: { now: string; worst: string }) {
  return (
    <>
      <td className="py-0.5 pl-2 text-right">{now}</td>
      <td className="py-0.5 pl-2 text-right">{worst}</td>
    </>
  )
}

const HEAD = "font-normal text-right pl-2"

/** The power budget as tables (PLAN 19.5): sources with their sag and life, then loads. */
export function PowerBudgetTables({ budget }: { budget: PowerBudget }) {
  const { sources, loads, total, onlyWorst } = budget
  const anyLife = sources.some((s) => s.life.now !== null || s.life.worst !== null)
  return (
    <>
      {!budget.solved && (
        <p role="alert" className="text-destructive">
          The circuit does not solve, so these figures are only its last try. See Results.
        </p>
      )}
      {onlyWorst.length > 0 && (
        <section aria-label="Only at worst" className="flex flex-col gap-1">
          <h3 className="font-medium text-warning">Goes wrong only at worst</h3>
          <ul className="list-disc pl-4">
            {onlyWorst.map((d, i) => (
              <li key={i}>{d.message}</li>
            ))}
          </ul>
        </section>
      )}
      <table className="w-full tabular-nums" aria-label="Sources">
        <thead className="text-muted-foreground">
          <tr>
            <th className="text-left font-normal">Source</th>
            <th className={HEAD}>Now</th>
            <th className={HEAD}>At worst</th>
          </tr>
        </thead>
        {sources.map((s) => (
          <tbody key={s.node} className="border-t border-border">
            <tr>
              <th scope="row" className="max-w-40 truncate text-left font-medium">
                {s.label}
              </th>
              <Pair now={quantity(s.now.power, "W")} worst={quantity(s.worst.power, "W")} />
            </tr>
            <tr>
              <td className="pl-2 text-muted-foreground">Voltage</td>
              <Pair now={quantity(s.now.volts, "V")} worst={quantity(s.worst.volts, "V")} />
            </tr>
            <tr>
              <td className="pl-2 text-muted-foreground">Current</td>
              <Pair now={quantity(s.now.amps, "A")} worst={quantity(s.worst.amps, "A")} />
            </tr>
            {(s.life.now !== null || s.life.worst !== null) && (
              <tr>
                <td className="pl-2 text-muted-foreground">Lasts</td>
                <Pair now={life(s.life.now)} worst={life(s.life.worst)} />
              </tr>
            )}
          </tbody>
        ))}
      </table>
      {!anyLife && (
        <p className="text-muted-foreground">
          Set a battery&apos;s capacity in its properties to see how long it lasts.
        </p>
      )}
      <table className="w-full tabular-nums" aria-label="Loads">
        <thead className="text-muted-foreground">
          <tr>
            <th className="text-left font-normal">Load</th>
            <th className={HEAD}>Now</th>
            <th className={HEAD}>At worst</th>
          </tr>
        </thead>
        <tbody>
          {loads.map((l) => (
            <tr key={l.node} className="border-t border-border">
              <th scope="row" className="max-w-40 truncate text-left font-normal">
                {l.label}
              </th>
              <Pair now={quantity(l.now, "W")} worst={quantity(l.worst, "W")} />
            </tr>
          ))}
          <tr className="border-t border-border font-medium">
            <th scope="row" className="text-left font-medium">
              Total
            </th>
            <Pair now={quantity(total.now, "W")} worst={quantity(total.worst, "W")} />
          </tr>
        </tbody>
      </table>
    </>
  )
}
