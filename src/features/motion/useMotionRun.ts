import type { MateId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { useMotionStore, type MotionRun } from "@/store/session/motionStore"
import { sameAssembly } from "./motionService"

/** The last check of this mate, while the assembly is still the one it looked at. */
export function useMotionRun(mate: MateId | null): MotionRun | null {
  const run = useMotionStore((s) => (s.run && s.run.mate === mate ? s.run : null))
  const holds = useDocumentStore((s) => run !== null && sameAssembly(s.doc, run.doc, run.mate))
  return holds ? run : null
}
