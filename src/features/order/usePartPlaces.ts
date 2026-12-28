import { useMemo } from "react"
import { placesAt } from "@/core/assembly/order/explode"
import { scale } from "@/core/math/vec3"
import type { PartId, Vec3 } from "@/core/schema"
import { useOrderStore } from "@/store/session/orderStore"
import { useSessionStore } from "@/store/session/sessionStore"
import { useOrderRun } from "./useOrderRun"

export interface PartPlace {
  id: PartId
  /** How far it stands from where it belongs, mm. */
  offset: Vec3
  /** Whether it is what the step shown puts in place. */
  moving: boolean
}

/** The parts of the exploded view and where they stand; null while it is not shown. */
export function usePartPlaces(): PartPlace[] | null {
  const run = useOrderRun()
  const view = useOrderStore((s) => s.view)
  const testMode = useSessionStore((s) => s.testMode)
  return useMemo(() => {
    if (!run || !view || testMode) return null
    const { plan, explosion, units } = run
    const at =
      view.step === null
        ? new Map([...explosion.offsets].map(([id, d]) => [id, scale(d, view.amount)] as const))
        : placesAt(plan, explosion.travels, view.step, view.amount)
    const moves = view.step === null ? [] : (plan.steps[view.step]?.moves ?? [])
    return units.flatMap((u) => {
      // Units that no move frees stay where they are.
      const offset = at.get(u.id) ?? (view.step === null ? ([0, 0, 0] as Vec3) : null)
      return offset ? u.parts.map((id) => ({ id, offset, moving: moves.includes(u.id) })) : []
    })
  }, [run, view, testMode])
}
