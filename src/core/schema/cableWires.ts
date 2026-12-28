import type { SceneDocument } from "./document"
import type { EdgeId } from "./ids"

type Doc = Pick<SceneDocument, "schematic" | "connectors">

/** Whether a schematic wire exists and is electrical: what a cable can carry (PLAN 20.6). */
export function isElectricalWire(doc: Pick<SceneDocument, "schematic">, id: EdgeId): boolean {
  const { nodes, edges, blockDefs } = doc.schematic
  const edge = Object.hasOwn(edges, id) ? edges[id] : undefined
  const node = edge && Object.hasOwn(nodes, edge.source) ? nodes[edge.source] : undefined
  const def = node && Object.hasOwn(blockDefs, node.blockDefId) ? blockDefs[node.blockDefId] : null
  return def?.ports.find((p) => p.key === edge?.sourcePort)?.domain === "electrical"
}

/**
 * A cable's wires exist, are electrical, number at most its conductors, and no wire runs in
 * two cables (its resistance would be counted twice).
 */
export function checkCableWires(doc: Doc, report: (path: string, message: string) => void): void {
  const carried = new Set<string>()
  for (const [key, c] of Object.entries(doc.connectors)) {
    if (c.kind !== "cable" || !c.wires) continue
    if (c.wires.length > c.conductors)
      report(`connectors.${key}.wires`, "names more wires than it has conductors")
    c.wires.forEach((id, i) => {
      if (!isElectricalWire(doc, id))
        report(`connectors.${key}.wires.${i}`, "is not an electrical wire of the schematic")
      if (carried.has(id)) report(`connectors.${key}.wires.${i}`, "is already carried by a cable")
      carried.add(id)
    })
  }
}
