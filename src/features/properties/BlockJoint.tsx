import { useMemo } from "react"
import type { MateId, NodeId } from "@/core/schema"
import { drivenJoints, jointKindOf } from "@/core/sim/live"
import { PickSelect } from "@/features/bindings/PickSelect"
import { mateOptions } from "@/features/bindings/pickerOptions"
import { useDocumentStore } from "@/store/document/documentStore"

/** Which mate a "Hinge in 3D" or "Slide in 3D" block stands for (PLAN 24.3). */
export function BlockJoint({ node }: { node: NodeId }) {
  const doc = useDocumentStore((s) => s.doc)
  const setJoint = useDocumentStore((s) => s.setBlockJoint)
  const kind = jointKindOf(doc, node)
  const options = useMemo(
    () => mateOptions(doc).filter((o) => doc.mates[o.value as MateId]?.type === kind),
    [doc, kind]
  )
  if (!kind) return null
  const mate = drivenJoints(doc)[node]
  return (
    <div className="flex flex-col gap-1">
      <PickSelect
        label={kind === "revolute" ? "Hinge" : "Slide"}
        value={mate}
        options={options}
        onChange={(v) => setJoint(node, v as MateId)}
      />
      <p className="text-xs text-muted-foreground">
        {mate
          ? "Power On in the toolbar runs the circuit: what is on this axis moves the parts, and gravity pulls on them."
          : "Choose the mate that what is on this axis moves."}
      </p>
    </div>
  )
}
