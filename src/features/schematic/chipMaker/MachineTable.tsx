import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { MachineLogic } from "@/core/schema/chip"
import { addState, removeState } from "@/core/sim/chip/machineEdit"
import { OptionSelect } from "../editor/OptionSelect"
import { CommitInput } from "./CommitInput"
import { NumberCell } from "./NumberCell"

type Transition = MachineLogic["transitions"][number]

/** A state machine as a table (PLAN 17.8): what each state sets, and when it is left. */
export function MachineTable({
  logic,
  outputs,
  onChange,
}: {
  logic: MachineLogic
  outputs: readonly string[]
  onChange: (logic: MachineLogic) => void
}) {
  const { states, transitions } = logic
  const setState = (i: number, state: MachineLogic["states"][number]) =>
    onChange({ ...logic, states: states.map((s, j) => (j === i ? state : s)) })
  const setRow = (i: number, row: Transition) =>
    onChange({ ...logic, transitions: transitions.map((t, j) => (j === i ? row : t)) })
  const indices = states.map((_, i) => String(i))
  const stateSelect = (label: string, value: number, pick: (i: number) => void) => (
    <span className="w-28">
      <OptionSelect
        label={label}
        value={String(value)}
        options={indices}
        text={(i) => states[Number(i)]?.name ?? i}
        onChange={(i) => pick(Number(i))}
      />
    </span>
  )
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-muted-foreground">
          States: the first is where it starts. An output left empty is 0.
        </legend>
        {states.map((s, i) => (
          <div
            key={i}
            role="group"
            aria-label={`State ${i + 1}`}
            className="flex flex-wrap items-center gap-2"
          >
            <CommitInput
              label="State name"
              value={s.name}
              maxLength={40}
              onCommit={(name) => name.trim() && setState(i, { ...s, name: name.trim() })}
              className="w-28"
            />
            {outputs.map((key) => (
              <label key={key} className="flex items-center gap-1 text-xs">
                <span className="font-mono text-muted-foreground">{key} =</span>
                <CommitInput
                  label={`${key} in ${s.name}`}
                  value={s.outputs[key] ?? ""}
                  maxLength={200}
                  placeholder="0"
                  onCommit={(text) => setState(i, { ...s, outputs: { ...s.outputs, [key]: text } })}
                  className="w-24 font-mono"
                />
              </label>
            ))}
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              disabled={states.length === 1}
              aria-label={`Remove state ${s.name}`}
              onClick={() => onChange(removeState(logic, i))}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="h-7 self-start text-xs"
          disabled={states.length >= 16}
          onClick={() => onChange(addState(logic))}
        >
          Add state
        </Button>
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-muted-foreground">
          Transitions, tried in order. A condition is an expression, such as <code>rises(IN)</code>;
          a time counts only in a Time run.
        </legend>
        {transitions.map((t, i) => (
          <div
            key={i}
            role="group"
            aria-label={`Transition ${i + 1}`}
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            {stateSelect("From", t.from, (from) => setRow(i, { ...t, from }))}
            <span aria-hidden>to</span>
            {stateSelect("To", t.to, (to) => setRow(i, { ...t, to }))}
            <span aria-hidden>when</span>
            <CommitInput
              label="Condition"
              value={t.when}
              maxLength={200}
              onCommit={(when) => setRow(i, { ...t, when })}
              className="w-40 font-mono"
            />
            <NumberCell
              label="after"
              unit="s"
              value={t.after ?? 0}
              min={0}
              max={1e9}
              onChange={(after) => setRow(i, { ...t, after })}
            />
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label={`Remove transition ${i + 1}`}
              onClick={() =>
                onChange({ ...logic, transitions: transitions.filter((_, j) => j !== i) })
              }
            >
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="h-7 self-start text-xs"
          disabled={transitions.length >= 32}
          onClick={() =>
            onChange({
              ...logic,
              transitions: [...transitions, { from: 0, to: states.length - 1, when: "true" }],
            })
          }
        >
          Add transition
        </Button>
      </fieldset>
    </div>
  )
}
