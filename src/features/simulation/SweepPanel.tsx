import { useId } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { sweepProblem } from "@/core/sim/analysis/sweep"
import { useDocumentStore } from "@/store/document/documentStore"
import { SweepAxisFields } from "./SweepAxisFields"
import { SweepGrid } from "./SweepGrid"
import { EMPTY_AXIS, numberParams, sweepSpec, type SweepFormState } from "./sweepForm"
import { useSweepRun } from "./useSweepRun"

/** The sweep dialog's body: what to sweep, Run and Cancel, then the verdicts. */
export function SweepPanel({
  form,
  onForm,
}: {
  form: SweepFormState
  onForm: (form: SweepFormState) => void
}) {
  const id = useId()
  const doc = useDocumentStore((s) => s.doc)
  const { running, message, sweep, names, run, cancel, save } = useSweepRun()
  const spec = sweepSpec(form)
  const params = spec.axes.map((a) => numberParams(doc, a.node).find((p) => p.key === a.param))
  const problem = sweepProblem(spec, params)
  return (
    <div className="flex min-w-0 flex-col gap-3 text-xs">
      <SweepAxisFields
        title="First parameter"
        axis={form.first}
        onChange={(first) => onForm({ ...form, first })}
      />
      <div className="flex items-center gap-2">
        <Switch
          id={`${id}-two`}
          checked={form.second !== null}
          onCheckedChange={(on) => onForm({ ...form, second: on ? EMPTY_AXIS : null })}
        />
        <Label htmlFor={`${id}-two`} className="text-xs">
          Second parameter (a grid)
        </Label>
      </div>
      {form.second && (
        <SweepAxisFields
          title="Second parameter"
          axis={form.second}
          onChange={(second) => onForm({ ...form, second })}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}-margin`} className="text-xs">
          Marginal within (% of a limit)
        </Label>
        <Input
          id={`${id}-margin`}
          className="h-7 w-16 text-xs tabular-nums"
          inputMode="decimal"
          value={form.margin}
          onChange={(e) => onForm({ ...form, margin: e.target.value })}
        />
        <Switch
          id={`${id}-stalled`}
          checked={form.stalled}
          onCheckedChange={(stalled) => onForm({ ...form, stalled })}
        />
        <Label htmlFor={`${id}-stalled`} className="text-xs">
          With every motor and servo stalled
        </Label>
      </div>
      <div className="flex items-center gap-2">
        {running ? (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={cancel}>
            Cancel
          </Button>
        ) : (
          <Button
            size="sm"
            className="h-7 text-xs"
            disabled={problem !== null}
            onClick={() => run(spec)}
          >
            Run
          </Button>
        )}
        {sweep && !running && (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={save}>
            Export CSV…
          </Button>
        )}
        {running ? (
          <span role="status">
            Solving {spec.axes.reduce((n, a) => n * a.values.length, 1)} points…
          </span>
        ) : (
          problem && <span className="text-muted-foreground">{problem}</span>
        )}
      </div>
      {message && (
        <p role="alert" className="text-destructive">
          {message}
        </p>
      )}
      {sweep && !running && <SweepGrid sweep={sweep} names={names} />}
    </div>
  )
}
