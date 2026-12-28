import { useId } from "react"
import { Label } from "@/components/ui/label"
import type { PrinterSize } from "@/core/print/bedFit"
import { NumberField } from "@/features/materials/controls/NumberField"
import { usePreferencesStore } from "@/store/preferences/preferencesStore"

const SIDES: { key: keyof PrinterSize; label: string }[] = [
  { key: "widthMm", label: "Width" },
  { key: "depthMm", label: "Depth" },
  { key: "heightMm", label: "Height" },
]

/** The size of the user's printer: kept on this computer, for every project (PLAN 21.3). */
export function PrinterFields() {
  const id = useId()
  const printer = usePreferencesStore((s) => s.printer)
  const setPrinter = usePreferencesStore((s) => s.setPrinter)
  return (
    <fieldset className="grid grid-cols-3 gap-1.5">
      <legend className="pb-0.5 text-xs text-muted-foreground">Your printer (mm)</legend>
      {SIDES.map(({ key, label }) => (
        <div key={key} className="flex flex-col gap-0.5">
          <Label htmlFor={`${id}-${key}`} className="text-xs font-normal text-muted-foreground">
            {label}
          </Label>
          <NumberField
            id={`${id}-${key}`}
            value={printer[key]}
            clamp={(v) => (Number.isFinite(v) && v >= 10 ? Math.min(v, 10_000) : null)}
            onChange={(v) => setPrinter({ ...usePreferencesStore.getState().printer, [key]: v })}
          />
        </div>
      ))}
    </fieldset>
  )
}
