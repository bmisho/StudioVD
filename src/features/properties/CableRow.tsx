import { Label } from "@/components/ui/label"

/** A label and its control on one row, the inspector's layout. */
export function CableRow({
  id,
  label,
  children,
}: {
  id: string
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[1fr_7rem] items-center gap-2 text-xs">
      <Label htmlFor={id} className="font-normal text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  )
}
