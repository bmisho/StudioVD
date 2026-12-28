import { applyPoint, fromPose } from "@/core/math/rigid"
import { normalize, rotate } from "@/core/math/vec3"
import type { Anchor, PartId, SceneDocument, Vec3 } from "@/core/schema"

/** Where a tool goes onto a fastener of the library (PLAN 22.4). */
export interface FastenerTool {
  part: PartId
  /** `in`: a key or bit in its end. `over`: a socket or spanner round it. */
  tool: "in" | "over"
  /** Where the tool starts, and the way it comes from, in the world. */
  at: Vec3
  axis: Vec3
}

/** The anchors the generators give their fasteners: the tool's end, and the far end of the head. */
const ENDS: Readonly<Record<string, { tool: string; foot?: string }>> = {
  "fastener.screw": { tool: "head", foot: "seat" },
  "fastener.nut": { tool: "top", foot: "bottom" },
  "fastener.setScrew": { tool: "socket" },
}

type Doc = Pick<SceneDocument, "parts" | "anchors" | "components" | "componentDefs">

/** The library's screws, nuts and set screws; other parts do not say that they are fasteners. */
export function fastenerTools(doc: Doc): FastenerTool[] {
  return Object.values(doc.components).flatMap((c): FastenerTool[] => {
    const def = c.def && Object.hasOwn(doc.componentDefs, c.def) ? doc.componentDefs[c.def] : null
    const made = Object.values(def?.manifest.parts ?? {})
      .map((p) => p.geometry)
      .find((g) => g.kind === "generated" && Object.hasOwn(ENDS, g.generator))
    const ends = made?.kind === "generated" ? ENDS[made.generator] : undefined
    if (made?.kind !== "generated" || !ends) return []
    const anchorAt = (key: string | undefined): Anchor | undefined => {
      const id = key && Object.hasOwn(c.anchors, key) ? c.anchors[key] : undefined
      return id && Object.hasOwn(doc.anchors, id) ? doc.anchors[id] : undefined
    }
    const [end, foot] = [anchorAt(ends.tool), anchorAt(ends.foot)]
    const part = end && Object.hasOwn(doc.parts, end.partId) ? doc.parts[end.partId] : undefined
    if (!end || !part?.visible) return []
    const place = fromPose(part.pose)
    // A hex head has no socket: its tool goes round it, from the seat up.
    const over = made.generator === "fastener.nut" || made.params.head === "hex"
    const from = over && foot ? foot : end
    return [
      {
        part: part.id,
        tool: over ? "over" : "in",
        at: applyPoint(place, from.frame.originMm),
        axis: normalize(rotate(place.q, end.frame.z)),
      },
    ]
  })
}
