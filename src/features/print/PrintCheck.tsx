import { ChevronRight } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { BUILD_UPS, type BuildUp } from "@/core/print/overhang"
import { PRINT_LIMITS, PRINT_PROCESSES, type PrintProcess } from "@/core/print/printLimits"
import type { PartId } from "@/core/schema"
import { NumberField } from "@/features/materials/controls/NumberField"
import { useDocumentStore } from "@/store/document/documentStore"
import { usePreferencesStore } from "@/store/preferences/preferencesStore"
import { usePrintStore } from "@/store/session/printStore"
import { PrinterFields } from "./PrinterFields"
import { PrintResults } from "./PrintResults"
import { PrintSelect } from "./PrintSelect"
import { cancelPrintCheck, startPrintCheck } from "./printService"
import { UP_LABELS } from "./upLabels"
import { usePrintRun } from "./usePrintRun"

const PROCESSES = PRINT_PROCESSES.map((value) => ({ value, label: PRINT_LIMITS[value].label }))
const UPS = [
  { value: "best" as const, label: "Least support" },
  ...BUILD_UPS.map((value) => ({ value, label: UP_LABELS[value] })),
]

/**
 * Print check (PLAN 21.6): can this part be printed on the user's printer, where does it need
 * support, where is it too thin, and what do its holes suit. It never changes the part.
 */
export function PrintCheck({ id }: { id: PartId }) {
  const fieldId = useId()
  const method = useDocumentStore((s) => s.doc.parts[id]?.bom?.method)
  // As chosen here; until then the process follows how the part is said to be made.
  const [chosen, setChosen] = useState<PrintProcess | null>(null)
  const process = chosen ?? (method === "sla" ? "sla" : "fdm")
  const [up, setUp] = useState<BuildUp | "best">("best")
  const [wall, setWall] = useState<number | null>(null)
  const minWallMm = wall ?? PRINT_LIMITS[process].minWallMm
  const running = usePrintStore((s) => (s.running?.part === id ? s.running : null))
  const message = usePrintStore((s) => s.message)
  const run = usePrintRun(id)
  // A check belongs to the inspector it was started from.
  useEffect(
    () => () => {
      cancelPrintCheck()
      usePrintStore.setState({ message: null })
    },
    [id]
  )
  const start = () =>
    void startPrintCheck(id, {
      process,
      up: up === "best" ? null : up,
      minWallMm,
      printer: usePreferencesStore.getState().printer,
    })
  return (
    <Collapsible defaultOpen={run !== null || method === "fdm" || method === "sla"}>
      <CollapsibleTrigger className="group flex w-full items-center gap-1 rounded-sm text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight className="size-3.5 group-data-[state=open]:rotate-90" aria-hidden />
        Print check
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1.5">
        <section aria-label="Print check" className="flex flex-col gap-1.5">
          <PrintSelect
            label="Printed in"
            value={process}
            options={PROCESSES}
            onChange={setChosen}
          />
          <PrintSelect label="Way up" value={up} options={UPS} onChange={setUp} />
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={fieldId} className="text-xs font-normal text-muted-foreground">
              Thinnest wall (mm)
            </Label>
            <NumberField
              id={fieldId}
              className="w-20"
              value={minWallMm}
              clamp={(v) => (Number.isFinite(v) && v > 0 ? Math.min(v, 100) : null)}
              onChange={setWall}
            />
          </div>
          <PrinterFields />
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              title="Look for overhangs, thin walls and small holes, and whether it fits the printer"
              onClick={running ? cancelPrintCheck : start}
            >
              {running ? "Cancel" : "Check print"}
            </Button>
            {running && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {Math.round(running.progress * 100)}%
              </span>
            )}
          </div>
          <div role="status" className="text-xs empty:hidden">
            {message}
          </div>
          {run && <PrintResults run={run} />}
        </section>
      </CollapsibleContent>
    </Collapsible>
  )
}
