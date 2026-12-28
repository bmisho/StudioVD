import { useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { NumberField } from "@/features/materials/controls/NumberField"
import { useDocumentStore } from "@/store/document/documentStore"
import { useOrderStore } from "@/store/session/orderStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { OrderResults } from "./OrderResults"
import { cancelOrder, DEFAULT_TOOL_MM, startOrder } from "./orderService"
import { useOrderRun } from "./useOrderRun"

/**
 * Order of assembly (PLAN 22.5), shown while nothing is selected: whether the parts go together
 * by straight moves, in which order and from where, with room for each screw's tool.
 */
export function OrderSection() {
  const id = useId()
  const [length, setLength] = useState(DEFAULT_TOOL_MM)
  const enough = useDocumentStore(
    (s) => Object.values(s.doc.parts).filter((p) => p.visible).length > 1
  )
  const testMode = useSessionStore((s) => s.testMode)
  const running = useOrderStore((s) => s.running)
  const message = useOrderStore((s) => s.message)
  const run = useOrderRun()
  // The parts go back where they belong when something is selected.
  useEffect(
    () => () => {
      cancelOrder()
      useOrderStore.setState({ view: null, message: null })
    },
    []
  )
  if (!enough) return null
  return (
    <section aria-label="Order of assembly" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-semibold">Order of assembly</h3>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
          Tool length (mm)
        </Label>
        <NumberField
          id={id}
          className="w-20"
          value={length}
          clamp={(v) => (Number.isFinite(v) && v > 0 ? Math.min(v, 1000) : null)}
          onChange={setLength}
        />
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          disabled={testMode}
          title={
            testMode
              ? "Leave test mode first"
              : "Take the assembly apart part by part, and list the way back"
          }
          onClick={running ? cancelOrder : () => void startOrder(length)}
        >
          {running ? "Cancel" : "Work it out"}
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
      {run && !testMode && <OrderResults run={run} />}
    </section>
  )
}
