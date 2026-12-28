import { Button } from "@/components/ui/button"
import type { EdgeId } from "@/core/schema"
import { portOf } from "@/core/sim/connections"
import { DOMAIN_STYLE } from "@/features/schematic/domainStyle"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { CarriedWire } from "./CarriedWire"
import { PropertyField } from "./PropertyField"
import { wireEnd } from "./wireText"

/** A schematic wire: its domain, the two ports it joins, and the cable it runs in, if any. */
export function WireProperties({ id }: { id: EdgeId }) {
  const schematic = useDocumentStore((s) => s.doc.schematic)
  const cable = useDocumentStore((s) =>
    Object.values(s.doc.connectors).find((c) => c.kind === "cable" && c.wires?.includes(id))
  )
  const select = useSessionStore((s) => s.select)
  const edge = Object.hasOwn(schematic.edges, id) ? schematic.edges[id] : undefined
  if (!edge) return null
  const domain = portOf({ schematic }, { node: edge.source, port: edge.sourcePort })?.domain
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-xs font-medium text-muted-foreground">Wire</h3>
      {domain && <PropertyField label="Domain" value={DOMAIN_STYLE[domain].name} />}
      <PropertyField label="From" value={wireEnd({ schematic }, id, "source")} />
      <PropertyField label="To" value={wireEnd({ schematic }, id, "target")} />
      {cable && (
        <>
          <div className="flex justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Runs in</span>
            <Button
              variant="link"
              size="sm"
              className="h-auto min-w-0 shrink p-0 text-xs"
              title={`Show ${cable.name}`}
              onClick={() => select([{ kind: "connector", id: cable.id }])}
            >
              <span className="truncate">{cable.name}</span>
            </Button>
          </div>
          <CarriedWire id={id} />
        </>
      )}
      {!cable && domain === "electrical" && (
        <p className="text-xs text-muted-foreground">
          Ideal, no resistance. Pick it in a cable&rsquo;s properties to use that cable&rsquo;s.
        </p>
      )}
    </div>
  )
}
