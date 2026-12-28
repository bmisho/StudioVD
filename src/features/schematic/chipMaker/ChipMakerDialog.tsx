import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { draftOf, starterChip, type ChipDraft } from "@/core/sim/chip/draft"
import { useDocumentStore } from "@/store/document/documentStore"
import { useChipMakerStore, type ChipMakerTarget } from "@/store/session/chipMakerStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { ChipMakerBody } from "./ChipMakerBody"

/** Creates or changes the chip; why not, if the document refused it. */
function applyTo(target: ChipMakerTarget, draft: ChipDraft): string | null {
  const store = useDocumentStore.getState()
  if ("def" in target) return store.updateChip(target.def, draft)
  const made = store.createChip(draft, target.at)
  if ("refused" in made) return made.refused
  useSessionStore.getState().select([{ kind: "node", id: made.node }])
  return null
}

/** The chip maker (PLAN 17.8): a block from pins with kinds and what it does with them. */
export function ChipMakerDialog() {
  const target = useChipMakerStore((s) => s.target)
  const close = useChipMakerStore((s) => s.close)
  const def = useDocumentStore((s) =>
    target && "def" in target ? s.doc.schematic.blockDefs[target.def] : undefined
  )
  // The last one shown stays while the dialog animates closed.
  const [last, setLast] = useState(target)
  if (target && target !== last) setLast(target)
  const [lastDef, setLastDef] = useState(def)
  if (def && def !== lastDef) setLastDef(def)
  const shown = target ?? last
  const edited = shown && "def" in shown ? (def ?? lastDef) : undefined
  const isNew = shown !== null && "at" in shown
  const open = target !== null && ("at" in target || def?.chip !== undefined)
  const chip = edited?.chip
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{isNew ? "New chip" : "Edit chip"}</DialogTitle>
          <DialogDescription>
            {isNew
              ? "Give it pins, choose what it does, and wire it like any other block."
              : "Every block of this chip changes with it. Wires to removed pins go."}
          </DialogDescription>
        </DialogHeader>
        {shown && (isNew || chip) && (
          <ChipMakerBody
            key={edited?.id ?? "new"}
            initial={edited && chip ? draftOf({ ...edited, chip }) : starterChip()}
            action={isNew ? "Create" : "Apply"}
            apply={(draft) => applyTo(shown, draft)}
            close={close}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
