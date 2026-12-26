import type { PartId } from "@/core/schema"
import { massText, momentsText, pointText, reasonsText, supportText } from "@/core/physics/massText"
import { useMassSummary, useMassTarget, useSupport } from "@/features/assembly/useMassSummary"
import { useDocumentStore } from "@/store/document/documentStore"
import { useMassViewStore } from "@/store/session/massViewStore"
import { PropertyField } from "./PropertyField"
import { PropertyToggle } from "./PropertyToggle"

/**
 * Mass, centre of gravity and principal moments of the selected parts, or of every part shown
 * when nothing is selected, at the design pose (PLAN 18.2). Parts whose share is an estimate
 * are named with the reason.
 */
export function MassSection() {
  const target = useMassTarget()
  const summary = useMassSummary(target.partIds)
  const support = useSupport(target.partIds, summary)
  const parts = useDocumentStore((s) => s.doc.parts)
  const showCog = useMassViewStore((s) => s.showCog)
  const setShowCog = useMassViewStore((s) => s.setShowCog)
  const n = summary.partCount
  const nameOf = (id: PartId) => (Object.hasOwn(parts, id) ? parts[id]?.name : undefined) ?? id
  return (
    <section aria-label="Mass properties" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-semibold">Mass properties</h3>
      <p className="text-xs text-muted-foreground">
        Of {n} {target.scope} {n === 1 ? "part" : "parts"}, at the design pose.
      </p>
      {n > 0 && (
        <>
          <PropertyField label="Mass" value={massText(summary.massKg)} />
          <PropertyField label="Centre of gravity" value={pointText(summary.cogMm)} />
          <PropertyField label="Principal moments" value={momentsText(summary.principal.values)} />
          <PropertyField label="On the ground" value={supportText(support)} />
          {summary.estimated.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-default text-warning">
                {summary.estimated.length} of {n} estimated
              </summary>
              <ul className="mt-1 flex flex-col gap-0.5 pl-3">
                {summary.estimated.map((e) => (
                  <li key={e.partId}>
                    {nameOf(e.partId)}: {reasonsText(e.reasons)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <PropertyToggle
            label="Show in 3D"
            hint="Draw the centre of gravity, its principal axes and the support polygon"
            checked={showCog}
            onChange={setShowCog}
          />
        </>
      )}
    </section>
  )
}
