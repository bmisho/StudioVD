import { Button } from "@/components/ui/button"
import type { Cable } from "@/core/connectors/cableMesh"
import { NumberField } from "@/features/materials/controls/NumberField"
import type { CableRating as Key } from "@/store/document/cableActions"
import { useDocumentStore } from "@/store/document/documentStore"
import { CableRow } from "./CableRow"

/** A limit the user may set in place of the sourced one, and take back. */
export function CableRating({
  cable,
  rating,
  label,
  value,
  own,
  max,
  guide,
}: {
  cable: Cable
  rating: Exclude<Key, "awg">
  label: string
  /** The limit that holds now; null when there is none. */
  value: number | null
  own: boolean
  max: number
  /** Where the sourced limit comes from. */
  guide: string
}) {
  const id = `cable-${cable.id}-${rating}`
  const set = useDocumentStore.getState().setCableRating
  return (
    <>
      <CableRow id={id} label={label}>
        <NumberField
          id={id}
          value={value ?? 0}
          aria-describedby={`${id}-guide`}
          clamp={(v) => (Number.isFinite(v) && v > 0 ? Math.min(max, Math.max(0.01, v)) : null)}
          onChange={(v) => set(cable.id, rating, v)}
        />
      </CableRow>
      <p id={`${id}-guide`} className="text-xs text-muted-foreground">
        {own ? "Your own limit. " : guide}
        {own && (
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            onClick={() => set(cable.id, rating, null)}
          >
            Use the guide
          </Button>
        )}
      </p>
    </>
  )
}
