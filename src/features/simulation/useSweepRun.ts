import { useEffect, useRef, useState } from "react"
import type { Sweep, SweepSpec } from "@/core/sim/analysis/sweep"
import { sweepCsv } from "@/core/sim/analysis/sweepCsv"
import { pickExportPath, writeExport } from "@/lib/tauri/files"
import { useDocumentStore } from "@/store/document/documentStore"
import { askSweep } from "./analysisService"
import { axisName } from "./sweepForm"

interface Done {
  sweep: Sweep
  /** The axes as they were named when it ran. */
  names: string[]
}

/** Runs one sweep at a time, cancelled when its dialog closes, and saves it as CSV. */
export function useSweepRun() {
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const run = (spec: SweepSpec) => {
    const { doc } = useDocumentStore.getState()
    const names = spec.axes.map((a) => axisName(doc, a))
    const { answer, cancel } = askSweep(spec)
    stop.current = cancel
    setRunning(true)
    setMessage(null)
    setDone(null)
    // A cancelled sweep never answers.
    void answer.then((a) => {
      setRunning(false)
      if (a.ok) setDone({ sweep: a.value, names })
      else setMessage(a.message)
    })
  }
  const cancel = () => {
    stop.current?.()
    setRunning(false)
  }
  const save = () => {
    if (!done) return
    const stem = useDocumentStore.getState().doc.project.name.trim() || "project"
    const write = async () => {
      const target = await pickExportPath("csv", `${stem} sweep`)
      if (!target.ok) return setMessage(target.error.message)
      if (target.value === null) return // cancelled
      const text = sweepCsv(done.sweep, done.names)
      const written = await writeExport(target.value.token, new TextEncoder().encode(text))
      setMessage(written.ok ? null : written.error.message)
    }
    void write()
  }
  return {
    running,
    message,
    sweep: done?.sweep ?? null,
    names: done?.names ?? [],
    run,
    cancel,
    save,
  }
}
