import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Cable } from "@/core/connectors/cableMesh"
import { cableAwg, conductorOhms, currentLimit } from "@/core/connectors/cableWire"
import { WIRE_GAUGES } from "@/core/connectors/wireSpecs"
import { isElectricalWire, type EdgeId } from "@/core/schema"
import { quantity } from "@/core/sim/format"
import { useDocumentStore } from "@/store/document/documentStore"
import { CableRating } from "./CableRating"
import { CableRow } from "./CableRow"
import { CarriedWire } from "./CarriedWire"
import { PropertyField } from "./PropertyField"
import { wireName } from "./wireText"

/**
 * The schematic wires a cable carries, one per conductor (PLAN 20.6): its gauge and length
 * are then a resistance in the solve, and its current is held against a rating.
 */
export function CableWires({ cable: c }: { cable: Cable }) {
  const schematic = useDocumentStore((s) => s.doc.schematic)
  const { setCableWires, setCableRating } = useDocumentStore.getState()
  const edges = (Object.keys(schematic.edges) as EdgeId[]).filter((id) =>
    isElectricalWire({ schematic }, id)
  )
  const wires = c.wires ?? []
  const limit = currentLimit(c)
  const fitted = cableAwg({ outerMm: c.outerMm })
  const id = `cable-${c.id}`
  const pick = (i: number, value: string) => {
    const next = wires.filter((w, k) => k !== i && w !== value)
    if (value !== "none") next.splice(i, 0, value as EdgeId)
    setCableWires(c.id, next)
  }
  // One place per conductor, but no empty place before a filled one.
  const places = Array.from({ length: Math.min(c.conductors, wires.length + 1) }, (_, i) => i)
  return (
    <section aria-label="Carries" className="flex flex-col gap-1.5">
      <h4 className="text-xs font-medium text-muted-foreground">Carries</h4>
      {edges.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Draw an electrical wire in the schematic to run it through this cable.
        </p>
      ) : (
        places.map((i) => (
          <Select key={i} value={wires[i] ?? "none"} onValueChange={(v) => pick(i, v)}>
            <SelectTrigger
              size="sm"
              className="h-7 w-full text-xs"
              aria-label={c.conductors === 2 ? `Schematic wire ${i + 1}` : "Schematic wire"}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" className="text-xs">
                No schematic wire
              </SelectItem>
              {edges.map((e) => (
                <SelectItem key={e} value={e} className="text-xs">
                  {wireName({ schematic }, e)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))
      )}
      <CableRow id={`${id}-awg`} label="Conductor">
        <Select
          value={c.awg === undefined ? "auto" : String(c.awg)}
          onValueChange={(v) => setCableRating(c.id, "awg", v === "auto" ? null : Number(v))}
        >
          <SelectTrigger id={`${id}-awg`} size="sm" className="h-7 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto" className="text-xs">
              {fitted} AWG (by size)
            </SelectItem>
            {WIRE_GAUGES.map((g) => (
              <SelectItem key={g.awg} value={String(g.awg)} className="text-xs">
                {g.awg} AWG
              </SelectItem>
            ))}
            {c.awg !== undefined && !WIRE_GAUGES.some((g) => g.awg === c.awg) && (
              <SelectItem value={String(c.awg)} className="text-xs">
                {c.awg} AWG
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </CableRow>
      <PropertyField label="Resistance, each wire" value={quantity(conductorOhms(c), "Ω")} />
      <CableRating
        cable={c}
        rating="maxCurrentA"
        label="Most current (A)"
        value={limit?.amps ?? null}
        own={limit?.own ?? false}
        max={1000}
        guide={
          limit
            ? "A guide for one wire in free air at 30 °C. Less in a closed box or a bundle."
            : "No sourced rating for this gauge: set your own to have it checked."
        }
      />
      {wires.map((w) => (
        <div key={w} className="flex flex-col gap-0.5">
          {wires.length > 1 && (
            <span className="truncate text-xs text-muted-foreground">
              {wireName({ schematic }, w)}
            </span>
          )}
          <CarriedWire id={w} />
        </div>
      ))}
    </section>
  )
}
