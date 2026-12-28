import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { cableIssueText } from "@/core/connectors/cableChecks"
import { cableMeetings, clashMeetings } from "@/core/physics/motionResult"
import type { ConnectorId, PartId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { useMotionStore, type MotionRun } from "@/store/session/motionStore"
import { coordinate, freeLimits, type SweepableMate } from "./motionRange"

const mm = (v: number) => `${v.toFixed(v < 1 ? 2 : 1)} mm`

/** What a check found: the free range, each thing met (a click shows it), and the positions. */
export function MotionResults({ run, mate }: { run: MotionRun; mate: SweepableMate }) {
  const index = useMotionStore((s) => s.index)
  const show = useMotionStore((s) => s.show)
  const { result, sweep } = run
  const { free, ends, samples, before } = result
  const at = (q: number) => coordinate(mate.type, q)
  // Names as they were checked: renaming a part makes the check stale anyway.
  const part = (id: PartId) => run.doc.parts[id]?.name ?? "?"
  const cable = (id: ConnectorId) => run.doc.connectors[id]?.name ?? "?"
  const q = samples[index]?.q ?? sweep.zero
  const clashes = clashMeetings(result, sweep.zero)
  const cables = cableMeetings(result, sweep.zero)
  const over = samples.find((s) => s.overLimits.length > 0)
  const rows = [
    ...clashes.map((m) => ({
      ...m,
      key: `${m.item.a}|${m.item.b}|${m.first}`,
      text: `${part(m.item.a)} hits ${part(m.item.b)}`,
      worse: `${mm(m.item.depthMm)} deep at ${at(samples[m.worst]?.q ?? 0)}`,
    })),
    ...cables.map((m) => ({
      ...m,
      key: `${m.item.cable}|${m.item.issue.kind}|${m.first}`,
      text: `${cable(m.item.cable)}: ${cableIssueText(m.item.issue)}`,
      worse: `at ${at(samples[m.worst]?.q ?? 0)}`,
    })),
  ]
  const hits = free.hitsMin || free.hitsMax
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <p role="status" className={hits ? "text-destructive" : "text-success"}>
        {hits
          ? `Moves freely from ${at(free.min)} to ${at(free.max)}, then collides.`
          : `Nothing collides from ${at(free.min)} to ${at(free.max)}.`}
      </p>
      {(ends.min !== null || ends.max !== null) && (
        <p className="text-muted-foreground">
          The linkage goes no further than{" "}
          {[ends.min, ends.max].flatMap((q) => (q === null ? [] : [at(q)])).join(" and ")}.
        </p>
      )}
      {rows.length > 0 && (
        <ul aria-label="Found on the way" className="flex flex-col">
          {rows.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                className="w-full rounded-sm px-1 py-0.5 text-left hover:bg-accent-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                title="Show it in 3D"
                onClick={() => show(r.worst)}
              >
                {r.text}
                <span className="block text-muted-foreground tabular-nums">
                  from {at(samples[r.first]?.q ?? 0)}, {r.worse}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Slider
          aria-label="Position shown"
          value={[index]}
          max={Math.max(samples.length - 1, 1)}
          onValueChange={([v]) => show(v ?? 0)}
        />
        <span className="w-16 shrink-0 text-right tabular-nums">{at(q)}</span>
      </div>
      {over && (
        <p className="text-warning">
          At {at(over.q)} a joint that moves with it is past its own limits.
        </p>
      )}
      {before.clashes.length > 0 && (
        <p className="text-muted-foreground">
          Already in each other as placed, and only counted when it gets deeper:{" "}
          {before.clashes.map((c) => `${part(c.a)} and ${part(c.b)} (${mm(c.depthMm)})`).join("; ")}
          .
        </p>
      )}
      {result.fits.length > 0 && (
        <p className="text-muted-foreground">
          Modelled in each other where they are joined, so not checked against each other:{" "}
          {result.fits.map((c) => `${part(c.a)} and ${part(c.b)}`).join("; ")}.
        </p>
      )}
      {before.cables.length > 0 && (
        <p className="text-muted-foreground">
          Already so as placed:{" "}
          {before.cables.map((c) => `${cable(c.cable)} ${cableIssueText(c.issue)}`).join("; ")}.
        </p>
      )}
      {run.boxes > 0 && (
        <p className="text-warning">
          {run.boxes} {run.boxes === 1 ? "part was" : "parts were"} checked as a box: the mesh had
          not loaded.
        </p>
      )}
      {hits && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 self-start text-xs"
          title="Set this mate's limits to the free range"
          onClick={() =>
            useDocumentStore.getState().updateMate(mate.id, { limits: freeLimits(mate.type, free) })
          }
        >
          Use the free range as limits
        </Button>
      )}
    </div>
  )
}
