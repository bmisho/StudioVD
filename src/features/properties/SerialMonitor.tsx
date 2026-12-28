import type { NodeId } from "@/core/schema"
import { useSimulationStore } from "@/store/session/simulationStore"

const decoder = new TextDecoder()

/** What the program sent, one character per byte, read as UTF-8 like the Arduino IDE does. */
const textOf = (bytes: string) => decoder.decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)))

/** The last of what a board's program sent on its serial port (PLAN 25.4). */
export function SerialMonitor({ node }: { node: NodeId }) {
  const serial = useSimulationStore((s) => s.result?.state[node]?.serial)
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs font-medium">Serial monitor</h4>
      <pre
        tabIndex={0}
        aria-label="Serial monitor"
        className="flex max-h-40 min-h-16 flex-col-reverse overflow-auto rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {typeof serial === "string" ? (
          textOf(serial)
        ) : (
          <span className="text-muted-foreground">
            Shows what the program sends while a Time run or the power is on.
          </span>
        )}
      </pre>
    </div>
  )
}
