import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PayloadSchema, type Port } from "@/core/schema"
import {
  addPin,
  powerPins,
  removePin,
  renamePin,
  rowKind,
  setKind,
  setPin,
  type ChipDraft,
  type RowKind,
} from "@/core/sim/chip/draft"
import { PIN_KINDS } from "@/core/sim/chip/newPin"
import { OptionSelect } from "../editor/OptionSelect"
import { CommitInput } from "./CommitInput"
import { PinSettings } from "./PinSettings"

const KINDS: readonly RowKind[] = [...PIN_KINDS.map((k) => k.kind), "dataIn", "dataOut"]
const kindName = (kind: RowKind) =>
  kind === "dataIn"
    ? "Signal in"
    : kind === "dataOut"
      ? "Signal out"
      : (PIN_KINDS.find((k) => k.kind === kind)?.name ?? kind)

/** A chip's pins (PLAN 17.8): name, kind, and the settings of that kind. */
export function PinTable({
  draft,
  onChange,
}: {
  draft: ChipDraft
  onChange: (draft: ChipDraft) => void
}) {
  const supplies = powerPins(draft.chip)
  const setPort = (port: Port) =>
    onChange({ ...draft, ports: draft.ports.map((p) => (p.key === port.key ? port : p)) })
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-xs font-medium text-muted-foreground">Pins</legend>
      {draft.ports.map((port) => {
        const pin = draft.chip.pins[port.key]
        return (
          <div
            key={port.key}
            role="group"
            aria-label={`Pin ${port.key}`}
            className="grid grid-cols-[6rem_8rem_1fr_1.75rem] items-center gap-2"
          >
            <CommitInput
              label="Pin name"
              value={port.key}
              maxLength={32}
              onCommit={(name) => onChange(renamePin(draft, port.key, name))}
              className="font-mono"
            />
            <OptionSelect<RowKind>
              label="Pin kind"
              value={rowKind(draft, port)}
              options={KINDS}
              text={kindName}
              onChange={(kind) => onChange(setKind(draft, port.key, kind))}
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {pin ? (
                <PinSettings
                  pin={pin}
                  supplies={supplies.filter((s) => s !== port.key)}
                  onChange={(p) => onChange(setPin(draft, port.key, p))}
                />
              ) : (
                <span className="w-24">
                  <OptionSelect
                    label="Carries"
                    value={port.payload ?? "number"}
                    options={PayloadSchema.options}
                    onChange={(payload) => setPort({ ...port, payload })}
                  />
                </span>
              )}
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label={`Remove pin ${port.key}`}
              onClick={() => onChange(removePin(draft, port.key))}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          </div>
        )
      })}
      <Button
        size="sm"
        variant="outline"
        className="h-7 self-start text-xs"
        onClick={() => onChange(addPin(draft, "digitalIn"))}
      >
        Add pin
      </Button>
    </fieldset>
  )
}
