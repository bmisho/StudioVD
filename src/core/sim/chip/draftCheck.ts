import { BlockDefSchema, type BlockDefId } from "@/core/schema"
import { checkBehaviour } from "../expr/check"
import { compiled, type ChipDraft } from "./draft"
import { without } from "./without"
import { withoutGoneOutputs } from "./machineEdit"

/** The draft after a change: its program made again, and what stops that. */
export const settled = (draft: ChipDraft) => compiled(withoutGoneOutputs(draft))

const ANY_ID = "00000000-0000-4000-8000-000000000000" as BlockDefId

/** The first thing wrong with a draft, in words, or null when it can be applied. */
export function draftProblem(draft: ChipDraft): string | null {
  const parsed = BlockDefSchema.safeParse({ id: ANY_ID, ...without(draft, "was") })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return issue?.path[0] === "name" ? "The chip needs a name" : (issue?.message ?? "Not valid")
  }
  const check = checkBehaviour(draft.behaviour, draft)
  if (check.error) return check.error.message
  if (check.unknown.length > 0) return `Not a pin or parameter: ${check.unknown.join(", ")}`
  if (check.readOnly.length > 0) return `Inputs cannot be set: ${check.readOnly.join(", ")}`
  return null
}
