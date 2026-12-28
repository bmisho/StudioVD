import {
  BlockDefSchema,
  type BlockDef,
  type BlockDefId,
  type Firmware,
  type SceneDocument,
} from "@/core/schema"
import {
  portsWithoutFirmware,
  takesFirmware,
  withPinRole,
  type PinRole,
} from "@/core/sim/firmware/boardPins"
import type { Get, Set } from "./actionTypes"
import { keepFittingWires } from "./schematicRepair"

export interface FirmwareActions {
  /**
   * Gives an Uno or Nano its compiled program (PLAN 25.4), or takes it away (null): then every
   * pin is a signal again and wires that no longer fit go. Why not, if refused.
   */
  setFirmware: (id: BlockDefId, firmware: Firmware | null) => string | null
  /** Makes a board's pin a terminal in the circuit or a signal; wires that no longer fit go. */
  setPinRole: (id: BlockDefId, key: string, role: PinRole) => void
}

const defOf = (doc: SceneDocument, id: BlockDefId): BlockDef | undefined =>
  Object.hasOwn(doc.schematic.blockDefs, id) ? doc.schematic.blockDefs[id] : undefined

export function firmwareActions(set: Set, get: Get): FirmwareActions {
  const replace = (def: BlockDef) =>
    set((s) => {
      s.doc.schematic.blockDefs[def.id] = def
      keepFittingWires(s.doc, def.id)
    })
  return {
    setFirmware: (id, firmware) => {
      const old = defOf(get().doc, id)
      if (!old) return "That block is gone"
      if (!takesFirmware(old)) return "Only an Arduino Uno or Nano runs a compiled program"
      const { firmware: had, ...rest } = old
      if (!firmware) {
        if (had) replace({ ...rest, ports: portsWithoutFirmware(old) })
        return null
      }
      const parsed = BlockDefSchema.safeParse({ ...rest, firmware })
      if (!parsed.success) return parsed.error.issues[0]?.message ?? "Not a valid program"
      replace(parsed.data)
      return null
    },
    setPinRole: (id, key, role) => {
      const old = defOf(get().doc, id)
      if (!old?.firmware) return
      const ports = withPinRole(old, key, role)
      if (ports.some((p, i) => p !== old.ports[i])) replace({ ...old, ports })
    },
  }
}
