import { BatteryMedium } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { PowerBudget } from "@/core/sim/analysis/powerBudget"
import { useSimulationStore } from "@/store/session/simulationStore"
import { askBudget, type Answer } from "./analysisService"
import { PowerBudgetTables } from "./PowerBudgetTables"

/** What every block draws now and with all motors stalled (PLAN 19.4, 19.5); open, it follows edits. */
export function PowerBudgetButton() {
  const [open, setOpen] = useState(false)
  const [budget, setBudget] = useState<Answer<PowerBudget> | null>(null)
  // Every live solve brings a new result: the budget is worked out again from it.
  const result = useSimulationStore((s) => s.result)
  useEffect(() => {
    if (!open || !result) return
    const { answer, cancel } = askBudget()
    let current = true
    void answer.then((a) => current && setBudget(a))
    return () => {
      current = false
      cancel()
    }
  }, [open, result])
  const sources = budget?.ok ? budget.value.sources.length : 0
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 gap-1 bg-background px-2 text-xs">
          <BatteryMedium className="size-3.5" aria-hidden />
          Power budget
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex max-h-[70vh] w-[28rem] flex-col gap-2 overflow-y-auto p-3 text-xs"
      >
        <p className="text-muted-foreground">
          Electrical power as the circuit is set now, and at worst: every motor and servo that is
          powered held still. Pumps and fans keep their rated current.
        </p>
        {!result && <p>Add a battery or a bench supply and wire it up first.</p>}
        {result && !budget && <p role="status">Working it out…</p>}
        {result && budget?.ok === false && (
          <p role="alert" className="text-destructive">
            {budget.message}
          </p>
        )}
        {result && budget?.ok && sources === 0 && <p>There is no battery or bench supply yet.</p>}
        {result && budget?.ok && sources > 0 && <PowerBudgetTables budget={budget.value} />}
      </PopoverContent>
    </Popover>
  )
}
