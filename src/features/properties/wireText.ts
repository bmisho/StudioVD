import type { EdgeId, SceneDocument } from "@/core/schema"
import { portOf } from "@/core/sim/connections"

type Doc = Pick<SceneDocument, "schematic">

/** One end of a schematic wire: "Battery · +". */
export function wireEnd(doc: Doc, id: EdgeId, end: "source" | "target"): string {
  const edge = Object.hasOwn(doc.schematic.edges, id) ? doc.schematic.edges[id] : undefined
  if (!edge) return "?"
  const [node, port] =
    end === "source" ? [edge.source, edge.sourcePort] : [edge.target, edge.targetPort]
  const label = doc.schematic.nodes[node]?.label ?? "?"
  return `${label} · ${portOf(doc, { node, port })?.name ?? port}`
}

/** A schematic wire by its two ends. */
export const wireName = (doc: Doc, id: EdgeId): string =>
  `${wireEnd(doc, id, "source")} → ${wireEnd(doc, id, "target")}`
