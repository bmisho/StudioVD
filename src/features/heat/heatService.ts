import { heatReport, type HeatCase } from "@/core/thermal/heatReport"
import { partSolid } from "@/features/motion/partSolid"
import { askHeat, type Asked } from "@/features/simulation/analysisService"
import type { HeatSources } from "@/core/sim/analysis/heatSources"
import { useDocumentStore } from "@/store/document/documentStore"
import { useHeatStore } from "@/store/session/heatStore"
import { heatBodies } from "./heatBodies"

// The heat check: the solver says what each block turns into heat, the meshes how it gets away.

let asked: Asked<HeatSources> | null = null

export function cancelHeat(): void {
  asked?.cancel()
  asked = null
  useHeatStore.setState({ running: false })
}

export async function startHeat(roomC: number): Promise<void> {
  cancelHeat()
  const { doc } = useDocumentStore.getState()
  const mine = (asked = askHeat())
  useHeatStore.setState({ running: true, run: null, view: null, message: null })
  const answer = await mine.answer
  if (asked !== mine) return
  asked = null
  if (!answer.ok) {
    useHeatStore.setState({ running: false, message: answer.message })
    return
  }
  try {
    let boxed = 0
    const found = heatBodies(doc, answer.value.sources, (part) => {
      const s = partSolid(doc, part)
      if (s.boxed) boxed++
      return s.solid
    })
    const report = heatReport(found.bodies, found.boxes, roomC)
    const temperatures = (c: HeatCase): Record<string, number> =>
      Object.fromEntries(
        // A component in a wall of its box goes over the wall.
        [
          ...report.boxes.map((b) => [b.id, b.wall[c]] as const),
          ...report.rows.map((r) => [r.id, r.celsius[c]] as const),
        ].flatMap(([id, t]) => (found.parts[id] ?? []).map((p) => [p, t] as const))
      )
    useHeatStore.setState({
      running: false,
      run: {
        doc,
        report,
        solved: answer.value.solved,
        unplaced: found.unplaced,
        boxed,
        parts: { now: temperatures("now"), worst: temperatures("worst") },
      },
      view: report.rows.length > 0 ? "worst" : null,
    })
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    useHeatStore.setState({ running: false, message: `It stopped: ${reason}` })
  }
}
