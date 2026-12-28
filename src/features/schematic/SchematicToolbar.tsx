import { Box, Cpu } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PowerBudgetButton } from "@/features/simulation/PowerBudgetButton"
import { ResultsButton } from "@/features/simulation/ResultsButton"
import { SweepButton } from "@/features/simulation/SweepButton"
import { TimeRunButton } from "@/features/simulation/TimeRunButton"
import { AddBlockMenu } from "./AddBlockMenu"

/** Above the schematic: add a built-in block or a new chip or black box. */
export function SchematicToolbar({
  onAddBlock,
  onAddBlackBox,
  onNewChip,
}: {
  onAddBlock: (modelKey: string) => void
  onAddBlackBox: () => void
  onNewChip: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Schematic tools">
      <AddBlockMenu onPick={onAddBlock} />
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 bg-background px-2 text-xs"
        onClick={onNewChip}
        title="Make a chip: pins with voltages and currents, timers, counters, state machines"
      >
        <Cpu className="size-3.5" aria-hidden />
        New chip…
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 bg-background px-2 text-xs"
        onClick={onAddBlackBox}
        title="A block whose ports and behaviour you define"
      >
        <Box className="size-3.5" aria-hidden />
        Black box
      </Button>
      <ResultsButton />
      <PowerBudgetButton />
      <TimeRunButton />
      <SweepButton />
    </div>
  )
}
