import { useState } from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** A text cell that applies when it is left or Enter is pressed, then shows what was kept. */
export function CommitInput({
  label,
  value,
  onCommit,
  className,
  ...rest
}: {
  label: string
  value: string
  onCommit: (text: string) => void
  className?: string
  maxLength?: number
  placeholder?: string
}) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    if (text !== null && text !== value) onCommit(text)
    setText(null)
  }
  return (
    <Input
      {...rest}
      aria-label={label}
      value={text ?? value}
      spellCheck={false}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit()
      }}
      className={cn("h-7 text-xs", className)}
    />
  )
}
