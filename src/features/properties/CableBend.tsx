import { useDeferredValue, useMemo, useState, useSyncExternalStore } from "react"
import { bendLimit, MIN_BEND_DIAMETERS } from "@/core/connectors/cableBend"
import { Button } from "@/components/ui/button"
import { cableIssueText, checkCable, lengthThatFits } from "@/core/connectors/cableChecks"
import type { Cable } from "@/core/connectors/cableMesh"
import { connectorFrames } from "@/core/connectors/frames"
import { assetLoadVersion, subscribeAssetLoads } from "@/features/viewport/parts/assetInertia"
import { partObstacles } from "@/features/viewport/parts/partObstacles"
import { useDocumentStore } from "@/store/document/documentStore"
import { CableRating } from "./CableRating"

/**
 * Whether a cable can lie where it is at the design pose without bending tighter than its
 * limit, and has room between the parts (PLAN 20.5, 20.7).
 */
export function CableBend({ cable }: { cable: Cable }) {
  // The check can take a tenth of a second: a field being typed in goes first.
  const c = useDeferredValue(cable)
  const [none, setNone] = useState<Cable | null>(null)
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
  const lengthen = () => {
    const frames = connectorFrames({ anchors, parts }, cable)
    const lengthMm = frames && lengthThatFits(cable, frames, obstacles.clear)
    if (lengthMm) useDocumentStore.getState().updateConnector(cable.id, { lengthMm })
    else setNone(cable)
  }
  const limit = bendLimit(cable)
  const times = c.conductors === 1 ? MIN_BEND_DIAMETERS.wire : MIN_BEND_DIAMETERS.bundle
  // Too short is said beside the length.
  const issues = (check?.issues ?? []).filter((i) => i.kind !== "short")
  return (
    <section aria-label="Bends" className="flex flex-col gap-1.5">
      <h4 className="text-xs font-medium text-muted-foreground">Bends</h4>
      <CableRating
        cable={cable}
        rating="minBendMm"
        label="Smallest inside radius (mm)"
        value={limit.mm}
        own={limit.own}
        max={1e5}
        guide={`${times} × its diameter (NASA workmanship guide).`}
      />
      <div role="status" className="flex flex-col text-xs empty:hidden">
        {check?.bendOk && (
          <p className="text-muted-foreground">It can lie here without a tighter bend.</p>
        )}
        {issues.map((i) => (
          <p key={i.kind} className="text-warning">
            {i.kind === "bend"
              ? `It ${cableIssueText(i)}.`
              : "Pinched: there is no room for it between the parts."}
          </p>
        ))}
        {none === cable && <p>No length tried is enough here: give it a gentler route.</p>}
      </div>
      {issues.some((i) => i.kind === "bend") && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 self-start text-xs"
          title="Lengthen it until it can lie here without a tighter bend"
          onClick={lengthen}
        >
          Set a length that fits
        </Button>
      )}
    </section>
  )
}
