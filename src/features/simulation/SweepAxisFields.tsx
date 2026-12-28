import { useId } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useDocumentStore } from "@/store/document/documentStore"
import { EMPTY_AXIS, numberParams, pickParam, sweepBlocks, type AxisForm } from "./sweepForm"

interface Choice {
  value: string
  label: string
}

function Pick(props: {
  label: string
  value: string
  options: Choice[]
  onPick: (v: string) => void
}) {
  return (
    <Select value={props.value} onValueChange={props.onPick}>
      <SelectTrigger size="sm" className="w-full text-xs" aria-label={props.label}>
        <SelectValue placeholder={props.label} />
      </SelectTrigger>
      <SelectContent>
        {props.options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-xs">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const FIELDS = [
  ["from", "From"],
  ["to", "To"],
  ["count", "Values"],
  ["list", "Or a list"],
] as const

/** One swept parameter (PLAN 19.6): its block, and a range or a list of values. */
export function SweepAxisFields({
  title,
  axis,
  onChange,
}: {
  title: string
  axis: AxisForm
  onChange: (axis: AxisForm) => void
}) {
  const id = useId()
  const doc = useDocumentStore((s) => s.doc)
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-border p-2">
      <legend className="px-1 text-xs font-medium">{title}</legend>
      <div className="grid grid-cols-2 gap-2">
        <Pick
          label="Block"
          value={axis.node}
          options={sweepBlocks(doc).map((b) => ({ value: b.id, label: b.label }))}
          onPick={(node) => onChange({ ...EMPTY_AXIS, node })}
        />
        <Pick
          label="Parameter"
          value={axis.param}
          options={numberParams(doc, axis.node).map((p) => ({
            value: p.key,
            label: p.unit && p.unit !== "1" ? `${p.name} (${p.unit})` : p.name,
          }))}
          onPick={(param) => onChange(pickParam(doc, axis, param))}
        />
      </div>
      <div className="grid grid-cols-[1fr_1fr_4rem_2fr] gap-2">
        {FIELDS.map(([key, label]) => (
          <div key={key} className="flex flex-col gap-1">
            <Label htmlFor={`${id}-${key}`} className="text-xs">
              {label}
            </Label>
            <Input
              id={`${id}-${key}`}
              className="h-7 text-xs tabular-nums"
              value={axis[key]}
              placeholder={key === "list" ? "3.3 5 9" : undefined}
              onChange={(e) => onChange({ ...axis, [key]: e.target.value })}
            />
          </div>
        ))}
      </div>
    </fieldset>
  )
}
