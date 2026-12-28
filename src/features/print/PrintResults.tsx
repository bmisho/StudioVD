import { PRINT_LIMITS } from "@/core/print/printLimits"
import type { PrintRun } from "@/store/session/printStore"
import { UP_LABELS } from "./upLabels"

const mm = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const size = (v: number) => mm.format(Number(v.toFixed(1)))
/** mm² read as cm² once there are many. */
const area = (v: number) => (v >= 1000 ? `${size(v / 100)} cm²` : `${size(v)} mm²`)

/** What a print check found, each finding with the colour it has in the 3D view. */
export function PrintResults({ run }: { run: PrintRun }) {
  const { fit, supportMm2, thinnestMm, holes } = run
  const limits = PRINT_LIMITS[run.process]
  const [w, d, h] = fit.sizeMm
  const turned = fit.turnedDeg === 0 ? "" : `, turned ${mm.format(fit.turnedDeg)}° on the bed`
  const small = holes.filter((g) => g.tooSmall)
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <p>
        {run.best ? "Needs least support with " : "Printed with "}
        {UP_LABELS[run.up].replace("Its", "its")} (the arrow).
      </p>
      <ul aria-label="Print findings" className="flex flex-col gap-1">
        <li className={fit.fits ? "text-success" : "text-destructive"}>
          {fit.fits
            ? `Fits the printer: ${size(w)} × ${size(d)} × ${size(h)} mm${turned}.`
            : `Does not fit the printer this way up: ${size(w)} × ${size(d)} × ${size(h)} mm.`}
        </li>
        <li className={supportMm2 > 0 ? "text-warning" : "text-success"}>
          {supportMm2 > 0
            ? `${area(supportMm2)} slopes less than ${limits.supportBelowDeg}° from the bed and needs support (amber). Short bridges are counted too.`
            : "Needs no support."}
        </li>
        <li className={thinnestMm === null ? "text-success" : "text-destructive"}>
          {thinnestMm === null
            ? `No wall thinner than ${mm.format(run.minWallMm)} mm.`
            : `Walls down to ${mm.format(thinnestMm)} mm, under the ${mm.format(run.minWallMm)} mm asked for (red).`}
        </li>
        {small.length > 0 && (
          <li className="text-destructive">
            Holes under {limits.minHoleMm} mm tend to close up (red):{" "}
            {small.map((g) => `${mm.format(g.diameterMm)} mm`).join(", ")}.
          </li>
        )}
      </ul>
      {holes.length > 0 && (
        <table className="w-full text-left">
          <caption className="pb-0.5 text-left text-muted-foreground">Round holes</caption>
          <tbody>
            {holes.map((g) => (
              <tr key={g.diameterMm} className="align-top">
                <th scope="row" className="pr-2 font-normal whitespace-nowrap tabular-nums">
                  {g.count} × {mm.format(g.diameterMm)} mm
                </th>
                <td className="text-muted-foreground">
                  {g.suits.length ? g.suits.join("; ") : "no usual screw size"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!run.watertight && (
        <p className="text-warning">
          The mesh is open, so a slicer may repair it and walls may be missed.
        </p>
      )}
      <p className="text-muted-foreground">
        Rules of thumb ({limits.source}): your printer and material may do better or worse.
      </p>
    </div>
  )
}
