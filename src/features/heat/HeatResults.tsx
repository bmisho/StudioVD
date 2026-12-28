import { quantity } from "@/core/sim/format"
import type { HeatRun } from "@/store/session/heatStore"
import { HeatScale } from "./HeatScale"
import { HeatTable } from "./HeatTable"

/** What gives way, how warm each component gets, and what the figures leave out. */
export function HeatResults({ run }: { run: HeatRun }) {
  const { report, unplaced, boxed, solved } = run
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {!solved && (
        <p role="alert" className="text-destructive">
          The circuit does not solve, so these figures are only its last try. See Results.
        </p>
      )}
      {report.findings.length > 0 ? (
        <ul aria-label="Heat findings" className="flex flex-col gap-0.5">
          {report.findings.map((f, i) => (
            <li key={i} className={f.when === "now" ? "text-destructive" : "text-warning"}>
              {f.when === "worst" ? "At worst: " : ""}
              {f.message}
            </li>
          ))}
        </ul>
      ) : (
        report.rows.length > 0 && (
          <p role="status" className="text-success">
            No plastic whose limit is known softens.
          </p>
        )
      )}
      {report.rows.length === 0 && <p role="status">Nothing in 3D gives off heat.</p>}
      {report.rows.length > 0 && (
        <>
          <HeatScale run={run} />
          <HeatTable report={report} />
        </>
      )}
      {unplaced.length > 0 && (
        <p className="text-muted-foreground">
          No part in 3D, so not counted:{" "}
          {unplaced.map((u) => `${u.label} (${quantity(u.worst, "W")} at worst)`).join(", ")}. Link
          a block to its part in the block&apos;s Properties.
        </p>
      )}
      {boxed > 0 && (
        <p className="text-warning">
          {boxed} {boxed === 1 ? "part was" : "parts were"} taken as a box: the mesh had not loaded.
        </p>
      )}
      <p className="text-muted-foreground">
        If it stays like that for good, in still air, each component on its own: heat passed on to
        what holds it is not counted, so most run cooler. One temperature per component; a chip
        inside is hotter than its case. At worst: motors and servos held still.
      </p>
    </div>
  )
}
