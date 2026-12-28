import { useMemo, useState, useSyncExternalStore } from "react"
import { connectorFrames, connectorSignature } from "@/core/connectors/frames"
import type { ClearPoint } from "@/core/connectors/cableClearance"
import type { Rigid } from "@/core/math/rigid"
import type { Connector, ConnectorId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { assetCache } from "./assetCache"
import { cableClearScope, type CableClearScope } from "./cableClearScope"
import { ConnectorView } from "./ConnectorView"
import { partObstacles } from "./partObstacles"
import { useLiveParts } from "./useLiveParts"

// Counts asset loads: the obstacles are gathered again once more meshes are in.
let loads = 0
assetCache.subscribe(() => void loads++)
const loadCount = () => loads

interface ConnectorDraw {
  c: Connector
  frames: Rigid[]
  signature: string
  clear: ClearPoint | undefined
}

/**
 * Every visible connector (PLAN 9.6), inside the pick root: at the design pose, or following
 * its parts live while test mode runs (PLAN 10.6). In design mode cables are kept out of the
 * parts (0.2.2), each rebuilt only when it or the parts near it change (`cableClearScope`);
 * test mode redraws every frame, so there they follow their route as laid.
 */
export function ConnectorsLayer() {
  const connectors = useDocumentStore((s) => s.doc.connectors)
  const anchors = useDocumentStore((s) => s.doc.anchors)
  const designParts = useDocumentStore((s) => s.doc.parts)
  const testMode = useSessionStore((s) => s.testMode)
  const parts = useLiveParts(designParts, anchors, connectors, testMode)
  const selection = useSessionStore((s) => s.selection)
  const assets = useDocumentStore((s) => s.doc.assets)
  const loaded = useSyncExternalStore(assetCache.subscribe, loadCount)
  const obstacles = useMemo(() => {
    if (testMode) return null
    void loaded // partObstacles reads the meshes from the asset cache: gather again on a load
    return partObstacles({ parts: designParts, assets })
  }, [testMode, designParts, assets, loaded])
  // Each cable's last clearance scope: a cache, written only by the memo below.
  const [scopes] = useState(() => new Map<ConnectorId, CableClearScope>())
  const views = useMemo((): ConnectorDraw[] => {
    const kept = new Set<ConnectorId>()
    const out = Object.values(connectors).flatMap((c): ConnectorDraw[] => {
      const frames = c.visible ? connectorFrames({ anchors, parts }, c) : null
      if (!frames) return []
      const base = connectorSignature(c, frames)
      if (c.kind !== "cable" || !obstacles)
        return [{ c, frames, signature: base, clear: undefined }]
      const scope = cableClearScope(scopes.get(c.id), base, obstacles)
      scopes.set(c.id, scope)
      kept.add(c.id)
      return [{ c, frames, signature: scope.signature, clear: scope.clear }]
    })
    for (const id of scopes.keys()) if (!kept.has(id)) scopes.delete(id)
    return out
  }, [connectors, anchors, parts, obstacles, scopes])
  const selected = useMemo(
    () => new Set(selection.flatMap((s) => (s.kind === "connector" ? [s.id] : []))),
    [selection]
  )
  return views.map(({ c, frames, signature, clear }) => (
    <ConnectorView
      key={c.id}
      connector={c}
      frames={frames}
      clear={clear}
      signature={signature}
      selected={selected.has(c.id)}
    />
  ))
}
