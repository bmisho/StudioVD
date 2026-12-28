import { useState } from "react"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { draftProblem, settled } from "@/core/sim/chip/draftCheck"
import type { ChipDraft } from "@/core/sim/chip/draft"
import { ChipPreview } from "./ChipPreview"
import { LogicSection } from "./LogicSection"
import { PinTable } from "./PinTable"

/** The chip maker's form over one draft; `apply` returns why it was refused, or null. */
export function ChipMakerBody({
  initial,
  action,
  apply,
  close,
}: {
  initial: ChipDraft
  action: string
  apply: (draft: ChipDraft) => string | null
  close: () => void
}) {
  const [{ draft, problem }, setState] = useState(() => settled(initial))
  const [refusal, setRefusal] = useState<string | null>(null)
  const change = (next: ChipDraft) => {
    setRefusal(null)
    setState(settled(next))
  }
  const shown = problem ?? draftProblem(draft) ?? refusal
  return (
    <>
      <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="grid grid-cols-[1fr_14rem] items-start gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="chip-name" className="text-xs text-muted-foreground">
              Chip name
            </Label>
            <Input
              id="chip-name"
              value={draft.name}
              maxLength={60}
              onChange={(e) => change({ ...draft, name: e.target.value })}
              className="h-7 text-xs"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Pins behave as real ones do: outputs drive loads through their resistance and draw
              from their supply. New pins start with typical 5 V logic values; take the real ones
              from the part&apos;s datasheet.
            </p>
          </div>
          <ChipPreview name={draft.name} ports={draft.ports} />
        </div>
        <PinTable draft={draft} onChange={change} />
        <LogicSection draft={draft} onChange={change} />
      </div>
      <DialogFooter className="items-center">
        {shown && (
          <p role="alert" className="mr-auto text-xs text-destructive">
            {shown}
          </p>
        )}
        <Button size="sm" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={(problem ?? draftProblem(draft)) !== null}
          onClick={() => {
            const why = apply(draft)
            if (why === null) close()
            else setRefusal(why)
          }}
        >
          {action}
        </Button>
      </DialogFooter>
    </>
  )
}
