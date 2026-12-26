import { applyTemplate, setLogic, type ChipDraft } from "@/core/sim/chip/draft"
import { outputKeys } from "@/core/sim/chip/compile"
import { starterMachine } from "@/core/sim/chip/machineEdit"
import { CHIP_TEMPLATES, findTemplate } from "@/core/sim/chip/templates"
import { BehaviourEditor } from "../editor/BehaviourEditor"
import { OptionSelect } from "../editor/OptionSelect"
import { ParamListEditor } from "../editor/ParamListEditor"
import { MachineTable } from "./MachineTable"
import { TemplateSettings } from "./TemplateSettings"

const OWN = ["program", "machine"]
const nameOf = (id: string) =>
  id === "program"
    ? "Own program"
    : id === "machine"
      ? "State machine"
      : (findTemplate(id)?.name ?? "From a newer StudioVD")

/** What the chip does (PLAN 17.8): a ready behaviour, a state table, or its own program. */
export function LogicSection({
  draft,
  onChange,
}: {
  draft: ChipDraft
  onChange: (draft: ChipDraft) => void
}) {
  const { logic } = draft.chip
  const id = logic.kind === "template" ? logic.id : logic.kind
  const options = [...OWN, ...CHIP_TEMPLATES.map((t) => t.id)]
  const pick = (next: string) => {
    if (next === id) return
    if (next === "program") onChange(setLogic(draft, { kind: "program" }))
    else if (next === "machine") onChange(setLogic(draft, starterMachine(draft)))
    else onChange(applyTemplate(draft, next))
  }
  const params = (
    <ParamListEditor
      key={id}
      params={draft.params}
      onChange={(list) => onChange({ ...draft, params: list })}
    />
  )
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium text-muted-foreground">What it does</legend>
      <span className="w-60">
        <OptionSelect
          label="What it does"
          value={id}
          options={options.includes(id) ? options : [...options, id]}
          text={nameOf}
          onChange={pick}
        />
      </span>
      {logic.kind === "template" && (
        <TemplateSettings draft={draft} logic={logic} onChange={onChange} />
      )}
      {logic.kind === "machine" && (
        <>
          <MachineTable
            logic={logic}
            outputs={outputKeys(draft)}
            onChange={(next) => onChange(setLogic(draft, next))}
          />
          {params}
        </>
      )}
      {logic.kind === "program" ? (
        <>
          {params}
          <BehaviourEditor
            value={draft.behaviour}
            def={draft}
            onChange={(behaviour) => onChange({ ...draft, behaviour })}
          />
        </>
      ) : (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">The program this makes</summary>
          <pre className="mt-1 overflow-x-auto rounded-md border border-border bg-surface px-2 py-1.5 font-mono">
            {draft.behaviour}
          </pre>
          <p className="mt-1 text-muted-foreground">Choose “Own program” to edit it.</p>
        </details>
      )}
    </fieldset>
  )
}
