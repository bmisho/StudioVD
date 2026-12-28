import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { BlockDef } from "@/core/schema"
import { roleOf, switchablePins } from "@/core/sim/firmware/boardPins"
import { useDocumentStore } from "@/store/document/documentStore"

/** Which of a board's pins are wired as pins, and which give a signal (PLAN 25.3). */
export function BoardPins({ def }: { def: BlockDef }) {
  const setPinRole = useDocumentStore((s) => s.setPinRole)
  const pins = switchablePins(def)
  const inCircuit = pins.filter((p) => roleOf(p) === "circuit").map((p) => p.key)
  const change = (next: string[]) => {
    for (const { key } of pins)
      if (next.includes(key) !== inCircuit.includes(key))
        setPinRole(def.id, key, next.includes(key) ? "circuit" : "signal")
  }
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs font-medium">Pins in the circuit</h4>
      <ToggleGroup
        type="multiple"
        size="sm"
        variant="outline"
        spacing={1}
        aria-label="Pins in the circuit"
        className="flex-wrap"
        value={inCircuit}
        onValueChange={change}
      >
        {pins.map((p) => (
          <ToggleGroupItem key={p.key} value={p.key} className="h-7 min-w-9 px-1 text-xs">
            {p.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">
        Switch on the pins that buttons, sensors, resistors or LEDs are wired to. The others give a
        signal: a pulse to a servo, a duty to a motor driver. Switching a pin removes its wires.
      </p>
    </div>
  )
}
