import { useMemo } from "react"
import { useCommands } from "@/app/commands/commandsContext"
import { restoreDialogFocus } from "@/app/dialogs/focusReturn"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { massText } from "@/core/physics/massText"
import { billOfMaterials } from "@/core/project/bom"
import { MAKE_METHOD_LABELS } from "@/core/project/bomEdit"
import { costsText, moneyText } from "@/core/project/bomExport"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"

const HEADERS = [
  "Name",
  "Qty",
  "Part number",
  "Vendor",
  "Made by",
  "Material",
  "Mass",
  "Cost",
  "Lead",
]

/** View › Bill of Materials… (PLAN 18.4): every part of the project, grouped, with totals. */
export function BomDialog() {
  const open = useSessionStore((s) => s.dialog === "bom")
  const closeDialog = useSessionStore((s) => s.closeDialog)
  const doc = useDocumentStore((s) => s.doc)
  const commands = useCommands()
  const bom = useMemo(() => (open ? billOfMaterials(doc) : null), [open, doc])
  const empty = !bom || bom.rows.length === 0
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeDialog()}>
      <DialogContent className="select-text sm:max-w-4xl" onCloseAutoFocus={restoreDialogFocus}>
        <DialogHeader>
          <DialogTitle>Bill of materials</DialogTitle>
          <DialogDescription>
            Every part of the project, hidden ones included. Set part numbers, costs and lead times
            in a part&apos;s properties.
          </DialogDescription>
        </DialogHeader>
        {empty ? (
          <p className="text-xs text-muted-foreground">The project has no parts yet.</p>
        ) : (
          <>
            {/* Focusable, so the table scrolls from the keyboard. */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Parts list"
              className="max-h-96 overflow-auto rounded-md border text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <table className="w-full tabular-nums">
                <thead className="sticky top-0 bg-surface text-left">
                  <tr>
                    {HEADERS.map((h) => (
                      <th key={h} scope="col" className="px-2 py-1.5 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bom.rows.map((r) => (
                    <tr key={r.partIds[0]} className="border-t border-border">
                      <td className="px-2 py-1">{r.name}</td>
                      <td className="px-2 py-1">{r.quantity}</td>
                      <td className="px-2 py-1">{r.bom.partNumber}</td>
                      <td className="px-2 py-1">{r.bom.vendor}</td>
                      <td className="px-2 py-1">
                        {r.bom.method && MAKE_METHOD_LABELS[r.bom.method]}
                      </td>
                      <td className="px-2 py-1">{r.material}</td>
                      <td className="px-2 py-1">{massText(r.massKg)}</td>
                      <td className="px-2 py-1">
                        {r.cost !== null && moneyText(r.cost, r.bom.currency)}
                      </td>
                      <td className="px-2 py-1">
                        {r.bom.leadTimeDays !== undefined && `${r.bom.leadTimeDays} d`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs">
              {bom.totals.partCount} {bom.totals.partCount === 1 ? "part" : "parts"} ·{" "}
              {massText(bom.totals.massKg)} · {costsText(bom.totals)}
              {bom.totals.longestLead &&
                ` · longest lead ${bom.totals.longestLead.days} days (${bom.totals.longestLead.name})`}
            </p>
          </>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            disabled={empty}
            onClick={() => commands.run("file.exportBomCsv")}
          >
            Export CSV…
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={empty}
            onClick={() => commands.run("file.exportBomMarkdown")}
          >
            Export report…
          </Button>
          <Button size="sm" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
