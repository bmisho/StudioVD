import type { BlockDef, Port } from "@/core/schema"
import { FIRMWARE_MODELS } from "@/core/schema/firmware"
import { pin as terminal } from "../models/define"
import { findModel } from "../models/registry"

// A board that runs its compiled program (PLAN 25.3) has pins that are pins: each can be a
// signal as before (a pulse for a servo, a duty for a driver) or a terminal in the circuit,
// where a button, a resistor or an LED goes straight on it.

export type PinRole = "signal" | "circuit"

/** Whether a block can run a compiled program. */
export const takesFirmware = (def: Pick<BlockDef, "simModel">): boolean =>
  def.simModel !== undefined && FIRMWARE_MODELS.has(def.simModel)

const PIN_KEY = /^([DA])(\d{1,2})$/

/** The board's number of a digital pin (A0 is 14), or null: A6 and A7 only measure. */
export function pinNumber(key: string): number | null {
  const [, kind, digits] = PIN_KEY.exec(key) ?? []
  if (kind === undefined) return null
  const n = Number(digits) + (kind === "A" ? 14 : 0)
  return n < 20 ? n : null
}

/** The ADC channel of an analog pin, or null. */
export function analogChannel(key: string): number | null {
  const [, kind, digits] = PIN_KEY.exec(key) ?? []
  return kind === "A" ? Number(digits) : null
}

export const roleOf = (port: Pick<Port, "domain">): PinRole =>
  port.domain === "electrical" ? "circuit" : "signal"

/** The pins of a board that can go either way, in its own order (D2 first). */
export const switchablePins = (def: Pick<BlockDef, "ports">): Port[] =>
  def.ports
    .filter((p) => PIN_KEY.test(p.key))
    .sort((a, b) => (pinNumber(a.key) ?? 99) - (pinNumber(b.key) ?? 99))

const originalPorts = (def: Pick<BlockDef, "simModel" | "ports">): Port[] =>
  (def.simModel !== undefined ? findModel(def.simModel)?.ports : undefined) ?? def.ports

/** The board's ports with `key` in the given role. */
export function withPinRole(def: BlockDef, key: string, role: PinRole): Port[] {
  if (!PIN_KEY.test(key)) return def.ports
  const original = originalPorts(def).find((p) => p.key === key)
  return def.ports.map((p) =>
    p.key !== key
      ? p
      : role === "circuit"
        ? terminal(key, p.name, key.startsWith("D") ? "right" : "left")
        : (original ?? p)
  )
}

/** The board as it comes, every pin a signal: what it goes back to without its program. */
export const portsWithoutFirmware = (def: BlockDef): Port[] => originalPorts(def)
