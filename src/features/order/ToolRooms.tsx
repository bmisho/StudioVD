import type { OrderRun, ToolRoom } from "@/store/session/orderStore"

const mm = (v: number) => `${v.toFixed(1)} mm`

/** A straight tool no wider than the head must get to it. */
const reached = (t: ToolRoom) => t.clearMm >= t.headMm - 0.05

/** Room for each fastener's tool when it goes in (PLAN 22.4); the troubled ones first. */
export function ToolRooms({ run, name }: { run: OrderRun; name: (id: string) => string }) {
  if (run.tools.length === 0) return null
  const sorted = [...run.tools].sort((a, b) => a.clearMm - a.headMm - (b.clearMm - b.headMm))
  return (
    <table className="w-full text-left">
      <caption className="pb-0.5 text-left text-muted-foreground">
        Room for a straight tool, {run.toolLengthMm} mm long
      </caption>
      <tbody>
        {sorted.map((t) => (
          <tr key={t.unit} className="align-top">
            <th scope="row" className="pr-2 font-normal">
              {name(t.unit)}
            </th>
            <td className={reached(t) ? "text-muted-foreground" : "text-destructive"}>
              {t.clearMm === Infinity
                ? "free"
                : reached(t)
                  ? `up to ${mm(t.clearMm)} wide${t.tool === "over" ? ", over the hexagon" : ""}`
                  : t.clearMm === 0
                    ? "blocked"
                    : `only ${mm(t.clearMm)} wide, its head is ${mm(t.headMm)}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
