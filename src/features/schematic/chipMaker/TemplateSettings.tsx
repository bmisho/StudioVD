import type { ChipLogic } from "@/core/schema/chip"
import { fitsRole, setLogic, type ChipDraft } from "@/core/sim/chip/draft"
import { findTemplate } from "@/core/sim/chip/templates"
import { without } from "@/core/sim/chip/without"
import { OptionSelect } from "../editor/OptionSelect"
import { NumberCell } from "./NumberCell"

/** "No pin": not a pin key (keys start with a letter). */
const NONE = "-"

/** Which pin plays each part of a template, and its settings (PLAN 17.8). */
export function TemplateSettings({
  draft,
  logic,
  onChange,
}: {
  draft: ChipDraft
  logic: Extract<ChipLogic, { kind: "template" }>
  onChange: (draft: ChipDraft) => void
}) {
  const template = findTemplate(logic.id)
  if (!template)
    return (
      <p className="text-xs text-warning">
        Made with a newer StudioVD: its program is kept as it is.
      </p>
    )
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">{template.summary}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {template.roles.map((role) => {
          const fitting = draft.ports.filter((p) => fitsRole(draft, p, role.use)).map((p) => p.key)
          const now = logic.roles[role.key]
          const value = now !== undefined && fitting.includes(now) ? now : NONE
          return (
            <span key={role.key} className="flex items-center gap-1 text-xs">
              <span aria-hidden className="text-muted-foreground">
                {role.name}
              </span>
              <span className="w-28">
                <OptionSelect
                  label={`${role.name} pin`}
                  value={value}
                  options={role.optional || value === NONE ? [...fitting, NONE] : fitting}
                  text={(k) => (k === NONE ? (role.optional ? "Not used" : "Choose…") : k)}
                  onChange={(key) => {
                    const others = without(logic.roles, role.key)
                    const roles = key === NONE ? others : { ...others, [role.key]: key }
                    onChange(setLogic(draft, { ...logic, roles }))
                  }}
                />
              </span>
            </span>
          )
        })}
        {draft.params.map((p) => (
          <NumberCell
            key={p.key}
            label={p.name}
            unit={p.unit}
            value={typeof p.default === "number" ? p.default : 0}
            {...(p.min === undefined ? {} : { min: p.min })}
            {...(p.max === undefined ? {} : { max: p.max })}
            onChange={(v) =>
              onChange({
                ...draft,
                params: draft.params.map((q) => (q.key === p.key ? { ...q, default: v } : q)),
              })
            }
          />
        ))}
      </div>
    </div>
  )
}
