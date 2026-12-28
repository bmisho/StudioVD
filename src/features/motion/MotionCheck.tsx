import { useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import type { Mate } from "@/core/schema"
import { NumberField } from "@/features/materials/controls/NumberField"
import { useMotionStore } from "@/store/session/motionStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { defaultRange, fromUi, type MotionRange, type SweepableMate } from "./motionRange"
import { MotionResults } from "./MotionResults"
import { cancelMotionCheck, startMotionCheck } from "./motionService"
import { useMotionRun } from "./useMotionRun"

const FIELDS = [
  { key: "from", label: "From" },
  { key: "to", label: "To" },
  { key: "step", label: "Step" },
] as const

const sweepable = (m: Mate): m is SweepableMate => m.type === "revolute" || m.type === "prismatic"

/**
 * Check motion (PLAN 20.3): takes a hinge or slider through a range and says what collides,
 * how far it moves freely, and which cables become too short, too bent or pinched.
 */
export function MotionCheck({ mate }: { mate: Mate }) {
  return sweepable(mate) ? <Check mate={mate} /> : null
}

function Check({ mate }: { mate: SweepableMate }) {
  const id = useId()
  // As typed; until then it follows the mate's limits.
  const [typed, setTyped] = useState<MotionRange | null>(null)
  const range = typed ?? defaultRange(mate)
  const running = useMotionStore((s) => (s.running?.mate === mate.id ? s.running : null))
  const message = useMotionStore((s) => s.message)
  const testMode = useSessionStore((s) => s.testMode)
  const run = useMotionRun(mate.id)
  // A check belongs to the inspector it was started from.
  useEffect(
    () => () => {
      cancelMotionCheck()
      useMotionStore.setState({ message: null })
    },
    []
  )
  const turns = mate.type === "revolute"
  const unit = turns ? "°" : "mm"
  const bound = turns ? 360 : 1e6
  const clamp = (key: keyof MotionRange) => (v: number) =>
    !Number.isFinite(v) || (key === "step" && v <= 0)
      ? null
      : Math.max(key === "step" ? 0.001 : -bound, Math.min(bound, v))
  const start = () =>
    void startMotionCheck(mate.id, {
      from: fromUi(mate.type, range.from),
      to: fromUi(mate.type, range.to),
      step: fromUi(mate.type, range.step),
    })
  return (
    <section aria-label="Check motion" className="flex flex-col gap-1.5">
      <h4 className="text-xs font-medium text-muted-foreground">Check motion</h4>
      <div className="grid grid-cols-3 gap-1.5">
        {FIELDS.map(({ key, label }) => (
          <div key={key} className="flex flex-col gap-0.5">
            <Label htmlFor={`${id}-${key}`} className="text-xs font-normal text-muted-foreground">
              {label} ({unit})
            </Label>
            <NumberField
              id={`${id}-${key}`}
              value={range[key]}
              clamp={clamp(key)}
              onChange={(v) => setTyped({ ...range, [key]: v })}
            />
          </div>
        ))}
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
              : "Take this joint through the range and find what collides"
          }
          onClick={running ? cancelMotionCheck : start}
        >
          {running ? "Cancel" : "Check"}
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
      {run && !testMode && <MotionResults run={run} mate={mate} />}
    </section>
  )
}
