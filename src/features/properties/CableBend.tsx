import { useMemo, useSyncExternalStore } from "react"
import { bendLimit, MIN_BEND_DIAMETERS } from "@/core/connectors/cableBend"
import { cableIssueText, checkCable } from "@/core/connectors/cableChecks"
import type { Cable } from "@/core/connectors/cableMesh"
import { connectorFrames } from "@/core/connectors/frames"
import { assetLoadVersion, subscribeAssetLoads } from "@/features/viewport/parts/assetInertia"
import { partObstacles } from "@/features/viewport/parts/partObstacles"
import { useDocumentStore } from "@/store/document/documentStore"
import { CableRating } from "./CableRating"
import { PropertyField } from "./PropertyField"

/**
 * A cable's tightest bend against its limit, and whether it has room between the parts
 * (PLAN 20.5, 20.7), measured on the centreline as it is drawn at the design pose.
 */
export function CableBend({ cable: c }: { cable: Cable }) {
  const parts = useDocumentStore((s) => s.doc.parts)
  const assets = useDocumentStore((s) => s.doc.assets)
  const anchors = useDocumentStore((s) => s.doc.anchors)
  const loaded = useSyncExternalStore(subscribeAssetLoads, assetLoadVersion)
  const obstacles = useMemo(() => {
    void loaded // the meshes come from the asset cache: gather them again on a load
    return partObstacles({ parts, assets })
  }, [parts, assets, loaded])
  const check = useMemo(() => {
    const frames = connectorFrames({ anchors, parts }, c)
    return frames && checkCable(c, frames, obstacles.clear)
  }, [c, anchors, parts, obstacles])
  const limit = bendLimit(c)
  const times = c.conductors === 1 ? MIN_BEND_DIAMETERS.wire : MIN_BEND_DIAMETERS.bundle
  // Too short is said beside the length.
  const issues = (check?.issues ?? []).filter((i) => i.kind !== "short")
  return (
    <section aria-label="Bends" className="flex flex-col gap-1.5">
      <h4 className="text-xs font-medium text-muted-foreground">Bends</h4>
      <PropertyField
        label="Tightest, inside"
        value={check?.tightestMm == null ? "straight" : `${check.tightestMm.toFixed(1)} mm`}
      />
      <CableRating
        cable={c}
        rating="minBendMm"
        label="Smallest allowed (mm)"
        value={limit.mm}
        own={limit.own}
        max={1e5}
        guide={`${times} × its diameter (NASA workmanship guide).`}
      />
      <div role="status" className="flex flex-col text-xs text-warning empty:hidden">
        {issues.map((i) => (
          <p key={i.kind}>
            This cable {i.kind === "pinch" ? "is " : ""}
            {cableIssueText(i)}.
          </p>
        ))}
      </div>
    </section>
  )
}
