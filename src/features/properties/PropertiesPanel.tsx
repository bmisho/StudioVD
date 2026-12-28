import { useMemo, useRef } from "react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { partsInSelection } from "@/core/scene/partsInSelection"
import { PartMaterialSection } from "@/features/materials/PartMaterialSection"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { AnchorProperties } from "./AnchorProperties"
import { ComponentSection } from "./ComponentSection"
import { ConnectAnchors } from "./ConnectAnchors"
import { CoupleMates } from "./CoupleMates"
import { ConnectorProperties } from "./ConnectorProperties"
import { GroupProperties } from "./GroupProperties"
import { MassSection } from "./MassSection"
import { MateProperties } from "./MateProperties"
import { NewMateProperties } from "./NewMateProperties"
import { NodeProperties } from "./NodeProperties"
import { WireProperties } from "./WireProperties"
import { PartProperties } from "./PartProperties"
import { ProjectProperties } from "./ProjectProperties"
import { showsNewMate, useFocusRescue } from "./useFocusRescue"

export function PropertiesPanel() {
  const selection = useSessionStore((s) => s.selection)
  const newMate = useSessionStore(showsNewMate)
  const single = selection.length === 1 ? selection[0] : undefined
  const parts = useDocumentStore((s) => s.doc.parts)
  const groups = useDocumentStore((s) => s.doc.groups)
  const body = useRef<HTMLDivElement>(null)
  useFocusRescue(body)
  // A group or several items: assign a material to every part in them (PLAN 6.4).
  const partIds = useMemo(
    () => (single?.kind === "part" ? [] : [...partsInSelection({ parts, groups }, selection)]),
    [single, parts, groups, selection]
  )
  const materials = partIds.length > 0 && <PartMaterialSection partIds={partIds} />

  let content
  if (newMate) content = <NewMateProperties />
  else if (selection.length === 0) content = <ProjectProperties />
  else if (single?.kind === "group")
    content = (
      <div className="flex flex-col gap-3">
        <GroupProperties key={single.id} id={single.id} />
        <ComponentSection key={`component-${single.id}`} groupId={single.id} />
        {materials}
      </div>
    )
  else if (single?.kind === "part") content = <PartProperties key={single.id} id={single.id} />
  else if (single?.kind === "anchor") content = <AnchorProperties key={single.id} id={single.id} />
  else if (single?.kind === "mate") content = <MateProperties key={single.id} id={single.id} />
  else if (single?.kind === "node") content = <NodeProperties key={single.id} id={single.id} />
  else if (single?.kind === "edge") content = <WireProperties key={single.id} id={single.id} />
  else if (single?.kind === "connector")
    content = <ConnectorProperties key={single.id} id={single.id} />
  else {
    const n = selection.length
    const anchorIds = selection.flatMap((s) => (s.kind === "anchor" ? [s.id] : []))
    const mateIds = selection.flatMap((s) => (s.kind === "mate" ? [s.id] : []))
    const [mateA, mateB] = mateIds
    content = (
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">
          {n} {n === 1 ? "item" : "items"} selected
        </p>
        {anchorIds.length === n && <ConnectAnchors anchors={anchorIds} />}
        {n === 2 && mateA && mateB && <CoupleMates mates={[mateA, mateB]} />}
        {materials}
      </div>
    )
  }

  // Radix lays its content out as a table, which grows with a long line instead of cutting it.
  return (
    <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]>div]:block!">
      {/* Inspector values are selectable so they can be copied into bug reports. */}
      <div
        ref={body}
        // Where focus goes when the control holding it disappears (useFocusRescue).
        tabIndex={-1}
        className="p-3 outline-none select-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {content}
        {/* Parts and groups only: mass means nothing for an anchor, a mate or a block. */}
        {!newMate && selection.every((i) => i.kind === "part" || i.kind === "group") && (
          <div className="mt-4 border-t border-border pt-3">
            <MassSection />
          </div>
        )}
      </div>
    </ScrollArea>
  )
}
