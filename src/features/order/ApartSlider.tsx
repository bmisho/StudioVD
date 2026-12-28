import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { useOrderStore } from "@/store/session/orderStore"

/** How far apart the parts stand in 3D: all of them, or those of the step shown. */
export function ApartSlider() {
  const view = useOrderStore((s) => s.view)
  const setView = useOrderStore((s) => s.setView)
  const amount = view?.amount ?? 0
  const step = view?.step ?? null
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-muted-foreground">
        {step === null ? "Explode" : `Step ${step + 1}`}
      </span>
      <Slider
        aria-label={step === null ? "Explode" : `Step ${step + 1} apart`}
        value={[Math.round(100 * amount)]}
        max={100}
        onValueChange={([v]) => {
          const next = (v ?? 0) / 100
          setView(next === 0 && step === null ? null : { step, amount: next })
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className="h-6 px-2 text-xs"
        aria-disabled={!view}
        title="Put every part back where it belongs"
        onClick={() => setView(null)}
      >
        Back
      </Button>
    </div>
  )
}
