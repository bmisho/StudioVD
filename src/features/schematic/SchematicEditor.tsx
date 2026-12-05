import "@xyflow/react/dist/style.css"
import { ReactFlowProvider } from "@xyflow/react"
import { TimelineBar } from "@/features/simulation/TimelineBar"
import { SchematicCanvas } from "./SchematicCanvas"

/** The schematic pane (Phase 11), with a time run's timeline under it (Phase 17). */
export function SchematicEditor() {
  return (
    <ReactFlowProvider>
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1">
          <SchematicCanvas />
        </div>
        <TimelineBar />
      </div>
    </ReactFlowProvider>
  )
}
