import { useMemo, useSyncExternalStore } from "react"
import { massSummary, type MassSummary } from "@/core/physics/massSummary"
import { partShown } from "@/core/scene/partShown"
import { partsInSelection } from "@/core/scene/partsInSelection"
import type { PartId } from "@/core/schema"
import {
  assetInertia,
  assetLoadVersion,
  subscribeAssetLoads,
} from "@/features/viewport/parts/assetInertia"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSessionStore } from "@/store/session/sessionStore"

export interface MassTarget {
  partIds: readonly PartId[]
  /** Selected parts (and groups' parts), or every part shown when nothing is selected. */
  scope: "selected" | "visible"
}

/** The parts the mass summary is about (PLAN 18.2). */
export function useMassTarget(): MassTarget {
  const parts = useDocumentStore((s) => s.doc.parts)
  const groups = useDocumentStore((s) => s.doc.groups)
  const selection = useSessionStore((s) => s.selection)
  const isolated = useSessionStore((s) => s.isolated)
  return useMemo(() => {
    if (selection.length > 0)
      return { partIds: [...partsInSelection({ parts, groups }, selection)], scope: "selected" }
    const only = isolated ? new Set<string>(isolated) : null
    const shown = Object.values(parts).filter((p) => partShown(p, only))
    return { partIds: shown.map((p) => p.id), scope: "visible" }
  }, [parts, groups, selection, isolated])
}

/** Mass, CoG and inertia of `partIds` at the design pose; exact once their meshes load. */
export function useMassSummary(partIds: readonly PartId[]): MassSummary {
  const parts = useDocumentStore((s) => s.doc.parts)
  const assets = useDocumentStore((s) => s.doc.assets)
  const materials = useDocumentStore((s) => s.doc.materials)
  const loads = useSyncExternalStore(subscribeAssetLoads, assetLoadVersion)
  return useMemo(() => {
    void loads // recompute when an asset finishes loading
    return massSummary({ parts, assets, materials }, partIds, (id) => assetInertia(id))
  }, [parts, assets, materials, partIds, loads])
}
