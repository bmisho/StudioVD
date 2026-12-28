import { Grid3x3 } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { SweepPanel } from "./SweepPanel"
import { EMPTY_SWEEP } from "./sweepForm"

/** Sweep (PLAN 19.6): which values of one or two parameters work. The project never changes. */
export function SweepButton() {
  // Kept while the dialog is closed, so a sweep can be adjusted and run again.
  const [form, setForm] = useState(EMPTY_SWEEP)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 gap-1 bg-background px-2 text-xs">
          <Grid3x3 className="size-3.5" aria-hidden />
          Sweep
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sweep</DialogTitle>
          <DialogDescription>
            Solves the circuit for each value of one or two parameters and says which work. Nothing
            in the project changes.
          </DialogDescription>
        </DialogHeader>
        <SweepPanel form={form} onForm={setForm} />
      </DialogContent>
    </Dialog>
  )
}
