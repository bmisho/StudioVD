import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import type { BlockDef, NodeId } from "@/core/schema"
import { flashToText, textToFlash } from "@/core/sim/firmware/flash"
import { parseIntelHex } from "@/core/sim/firmware/intelHex"
import { takesFirmware } from "@/core/sim/firmware/boardPins"
import { toastNotifier } from "@/lib/notify"
import { pickFirmware } from "@/lib/tauri/firmware"
import { useDocumentStore } from "@/store/document/documentStore"
import { BoardPins } from "./BoardPins"
import { SerialMonitor } from "./SerialMonitor"

/** An Uno's or Nano's compiled program (PLAN 25.4): load it, its pins, what it says. */
export function FirmwareSection({ node, def }: { node: NodeId; def: BlockDef }) {
  const setFirmware = useDocumentStore((s) => s.setFirmware)
  const [busy, setBusy] = useState(false)
  const choosing = useRef(false) // set at once: a second click lands before the re-render
  if (!takesFirmware(def)) return null

  const load = async () => {
    if (choosing.current) return
    choosing.current = true
    setBusy(true)
    const picked = await pickFirmware()
    choosing.current = false
    setBusy(false)
    const refuse = (why: string) => toastNotifier.error("Could not load the program", why)
    if (!picked.ok) return refuse(picked.error.message)
    if (picked.value === null) return // cancelled
    const program = parseIntelHex(picked.value.text)
    if (!program.ok) return refuse(program.message)
    const name = picked.value.name.slice(0, 120)
    const refused = setFirmware(def.id, { name, flash: flashToText(program.flash) })
    if (refused) refuse(refused)
  }

  const { firmware } = def
  return (
    <section aria-label="Compiled program" className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-muted-foreground">Compiled program</h3>
      {firmware ? (
        <p className="text-xs break-all">
          {firmware.name}{" "}
          <span className="text-muted-foreground tabular-nums">
            ({textToFlash(firmware.flash).length.toLocaleString("en-US")} bytes)
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Runs your own sketch on an emulated ATmega328P. In the Arduino IDE choose Sketch › Export
          Compiled Binary, then load the .hex file.
        </p>
      )}
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          disabled={busy}
          onClick={() => void load()}
        >
          {firmware ? "Replace…" : "Load .hex…"}
        </Button>
        {firmware && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            onClick={() => setFirmware(def.id, null)}
          >
            Remove
          </Button>
        )}
      </div>
      {firmware && <BoardPins def={def} />}
      {firmware && <SerialMonitor node={node} />}
    </section>
  )
}
