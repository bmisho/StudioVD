import { formatSi, parseSi } from "@/core/sim/siText"
import { CommitInput } from "./CommitInput"

/** A number with its name and unit beside it, typed with SI prefixes (`4.7k`, `20m`). */
export function NumberCell({
  label,
  unit,
  value,
  min = -Infinity,
  max = Infinity,
  onChange,
}: {
  label: string
  unit: string
  value: number
  min?: number
  max?: number
  onChange: (value: number) => void
}) {
  return (
    <span className="flex items-center gap-1 text-xs">
      <span aria-hidden className="text-muted-foreground">
        {label}
      </span>
      <CommitInput
        label={unit && unit !== "1" ? `${label} (${unit})` : label}
        value={formatSi(value)}
        onCommit={(text) => {
          const v = parseSi(text)
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)))
        }}
        className="w-16 text-right tabular-nums"
      />
      {unit !== "1" && (
        <span aria-hidden className="text-muted-foreground">
          {unit}
        </span>
      )}
    </span>
  )
}
