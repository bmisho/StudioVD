import { ChevronRight } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  bomText,
  MAKE_METHOD_LABELS,
  withBomMethod,
  withBomText,
  type BomTextField,
} from "@/core/project/bomEdit"
import { MAKE_METHODS, type PartId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { NameField } from "./NameField"

const FIELDS: { field: BomTextField; label: string; max: number; placeholder?: string }[] = [
  { field: "partNumber", label: "Part number", max: 64 },
  { field: "vendor", label: "Vendor", max: 120 },
  { field: "unitCost", label: "Unit cost", max: 16 },
  { field: "currency", label: "Currency", max: 3, placeholder: "EUR" },
  { field: "leadTimeDays", label: "Lead time (days)", max: 4 },
  { field: "note", label: "Note", max: 500 },
]
/** Radix Select has no empty value; this one stands for "not set". */
const UNSET = "unset"

/** A part's bill-of-materials record (PLAN 18.3). Each field edit is one undo entry. */
export function PartBomSection({ id }: { id: PartId }) {
  const part = useDocumentStore((s) => s.doc.parts[id])
  const setPartBom = useDocumentStore((s) => s.setPartBom)
  if (!part) return null
  const { bom } = part
  const setText = (field: BomTextField, text: string) => {
    // The stored record, not the rendered one: keystrokes can come before a render.
    const next = withBomText(useDocumentStore.getState().doc.parts[id]?.bom, field, text)
    if (next) setPartBom(id, next)
  }
  return (
    <Collapsible defaultOpen={bom !== undefined}>
      <CollapsibleTrigger className="group flex w-full items-center gap-1 rounded-sm text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight className="size-3.5 group-data-[state=open]:rotate-90" aria-hidden />
        Bill of materials
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1.5 flex flex-col gap-1.5">
        {FIELDS.map(({ field, label, max, placeholder }) => (
          <NameField
            key={field}
            id={`part-bom-${field}-${id}`}
            label={label}
            maxLength={max}
            placeholder={placeholder}
            name={bomText(bom, field)}
            rename={(text) => setText(field, text)}
          />
        ))}
        <Label htmlFor={`part-bom-method-${id}`} className="text-xs text-muted-foreground">
          Made by
        </Label>
        <Select
          value={bom?.method ?? UNSET}
          onValueChange={(v) =>
            setPartBom(
              id,
              withBomMethod(
                bom,
                MAKE_METHODS.find((m) => m === v)
              )
            )
          }
        >
          <SelectTrigger id={`part-bom-method-${id}`} size="sm" className="w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET} className="text-xs">
              Not set
            </SelectItem>
            {MAKE_METHODS.map((m) => (
              <SelectItem key={m} value={m} className="text-xs">
                {MAKE_METHOD_LABELS[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CollapsibleContent>
    </Collapsible>
  )
}
