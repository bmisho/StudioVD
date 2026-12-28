import type { HeatReport, Watts } from "@/core/thermal/heatReport"
import { quantity } from "@/core/sim/format"

const celsius = (c: number) => `${Math.round(c)} °C`

function Cells({ temperature, watts }: { temperature: Watts; watts?: Watts }) {
  return (["now", "worst"] as const).map((c) => (
    <td key={c} className="py-0.5 pl-2 text-right whitespace-nowrap">
      {celsius(temperature[c])}
      {watts && <div className="text-muted-foreground">{quantity(watts[c], "W")}</div>}
    </td>
  ))
}

/** Every heated component, the hottest first, then the air and the walls of closed boxes. */
export function HeatTable({ report }: { report: HeatReport }) {
  return (
    <table className="w-full tabular-nums" aria-label="Temperatures">
      <thead className="text-muted-foreground">
        <tr>
          <th className="text-left font-normal">Component</th>
          <th className="pl-2 text-right font-normal">Now</th>
          <th className="pl-2 text-right font-normal">At worst</th>
        </tr>
      </thead>
      <tbody>
        {report.rows.map((r) => (
          <tr key={r.id} className="border-t border-border align-top">
            <th scope="row" className="py-0.5 text-left font-normal">
              {r.name}
            </th>
            <Cells temperature={r.celsius} watts={r.watts} />
          </tr>
        ))}
        {report.boxes.flatMap((b) => [
          <tr key={`${b.id}/air`} className="border-t border-border align-top">
            <th scope="row" className="py-0.5 text-left font-normal">
              Air inside {b.name}
            </th>
            <Cells temperature={b.air} watts={b.watts} />
          </tr>,
          <tr key={`${b.id}/wall`} className="border-t border-border align-top">
            <th scope="row" className="py-0.5 text-left font-normal">
              Wall of {b.name}
            </th>
            <Cells temperature={b.wall} />
          </tr>,
        ])}
      </tbody>
    </table>
  )
}
