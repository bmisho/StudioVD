import { AVR_FLASH_BYTES } from "@/core/schema/firmware"

// Reading an Intel HEX file (PLAN 25.1), what the Arduino IDE exports: lines of
// `:LLAAAATT<data>CC`, each with a checksum. Anything out of place is refused in words.

export type HexResult = { ok: true; flash: Uint8Array } | { ok: false; message: string }

const DATA = 0
const END = 1
const SEGMENT = 2
const LINEAR = 4
/** Start addresses (types 3 and 5): an AVR starts at 0, so they say nothing here. */
const STARTS = new Set([3, 5])

const refuse = (message: string): HexResult => ({ ok: false, message })

/** A record's bytes, or null when it is not `:` and pairs of hex digits with a right checksum. */
function recordOf(line: string): number[] | null {
  if (!/^:([0-9a-fA-F]{2}){5,}$/.test(line)) return null
  const bytes: number[] = []
  for (let i = 1; i < line.length; i += 2) bytes.push(parseInt(line.slice(i, i + 2), 16))
  if (bytes.length !== (bytes[0] ?? 0) + 5) return null
  return bytes.reduce((sum, b) => sum + b, 0) % 256 === 0 ? bytes : null
}

/** The program memory a .hex file fills, from address 0 to its last byte (gaps read 0xFF). */
export function parseIntelHex(text: string): HexResult {
  const flash = new Uint8Array(AVR_FLASH_BYTES).fill(0xff)
  let base = 0
  let end = 0
  let first = Infinity
  let closed = false
  const lines = text.split(/\r\n|\r|\n/)
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    if (line === "") continue
    if (closed) return refuse(`Line ${i + 1} comes after the end of the program.`)
    const record = recordOf(line)
    if (!record)
      return refuse(
        i === 0
          ? "This is not an Intel HEX file. In the Arduino IDE use Sketch > Export Compiled Binary."
          : `Line ${i + 1} is damaged (its checksum does not fit).`
      )
    const [count = 0, high = 0, low = 0, type = -1] = record
    const value = ((record[4] ?? 0) << 8) | (record[5] ?? 0)
    if (type === END) closed = true
    else if (type === SEGMENT && count === 2) base = value * 16
    else if (type === LINEAR && count === 2) base = value * 65536
    else if (type === DATA) {
      const at = base + ((high << 8) | low)
      if (at + count > AVR_FLASH_BYTES)
        return refuse(
          "This program is larger than the 32 KB of an ATmega328P: was it compiled for an Uno or a Nano?"
        )
      flash.set(record.slice(4, 4 + count), at)
      if (count > 0) first = Math.min(first, at)
      end = Math.max(end, at + count)
    } else if (!STARTS.has(type)) return refuse(`Line ${i + 1} is of an unknown kind (${type}).`)
  }
  if (!closed) return refuse("The file stops before the end of the program.")
  if (end === 0) return refuse("There is no program in this file.")
  if (first > 0)
    return refuse("Nothing starts at address 0: this is a bootloader or a part of a program.")
  return { ok: true, flash: flash.slice(0, end) }
}
