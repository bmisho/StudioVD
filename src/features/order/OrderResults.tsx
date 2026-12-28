import { listed, stepTexts } from "@/core/assembly/order/orderText"
import { useOrderStore, type OrderRun } from "@/store/session/orderStore"
import { ApartSlider } from "./ApartSlider"
import { ToolRooms } from "./ToolRooms"

/** The order found: a click on a step shows it in 3D, the slider moves its parts in and out. */
export function OrderResults({ run }: { run: OrderRun }) {
  const view = useOrderStore((s) => s.view)
  const setView = useOrderStore((s) => s.setView)
  const { plan, units, fits } = run
  const names = new Map(units.map((u) => [u.id, u.name]))
  const name = (id: string) => names.get(id) ?? "?"
  const texts = stepTexts(plan, name)
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <p role="status" className={plan.stuck.length ? "text-destructive" : "text-success"}>
        {plan.stuck.length
          ? `${plan.stuck.length} of ${units.length} cannot be put in place by straight moves.`
          : `Goes together in ${texts.length} ${texts.length === 1 ? "step" : "steps"}, all straight moves.`}
      </p>
      {plan.stuck.length > 0 && (
        <ul aria-label="Held in place" className="flex flex-col gap-0.5">
          {plan.stuck.map((s) => (
            <li key={s.unit}>
              {name(s.unit)} is held by {listed(s.by.map(name)) || "nothing found"}.
            </li>
          ))}
        </ul>
      )}
      <ApartSlider />
      <p className="text-muted-foreground">Start with {listed(plan.base.map(name))}.</p>
      <ol aria-label="Steps" className="flex flex-col">
        {texts.map((text, i) => (
          <li key={i}>
            <button
              type="button"
              aria-pressed={view?.step === i}
              className="w-full rounded-sm px-1 py-0.5 text-left hover:bg-accent-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              title="Show this step in 3D"
              onClick={() => setView(view?.step === i ? null : { step: i, amount: 1 })}
            >
              {i + 1}. {text}
            </button>
          </li>
        ))}
      </ol>
      <ToolRooms run={run} name={name} />
      {fits.length > 0 && (
        <p className="text-muted-foreground">
          Modelled in each other, so the way with less in it was taken:{" "}
          {fits.map((pair) => listed(pair.map(name))).join("; ")}.
        </p>
      )}
      {run.boxes > 0 && (
        <p className="text-warning">
          {run.boxes} {run.boxes === 1 ? "part was" : "parts were"} taken as a box: the mesh had not
          loaded.
        </p>
      )}
      <p className="text-muted-foreground">
        Straight moves only, two at most for each part: no turning in, bending or snapping. Cables
        are not looked at.
      </p>
    </div>
  )
}
