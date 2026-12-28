// A program memory image as text: base64 in scene.json (PLAN 25.1), bytes for the emulator.
// Written out here because src/core has no DOM (`atob`) and no Node (`Buffer`).

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
const VALUE = new Map([...ALPHABET].map((c, i) => [c, i]))

export function flashToText(bytes: Uint8Array): string {
  const out: string[] = []
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i] ?? 0, bytes[i + 1], bytes[i + 2]]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    const sextet = (shift: number) => ALPHABET.charAt((n >> shift) & 63)
    out.push(
      sextet(18) +
        sextet(12) +
        (b === undefined ? "=" : sextet(6)) +
        (c === undefined ? "=" : sextet(0))
    )
  }
  return out.join("")
}

/** The bytes of `text`, which the schema has checked to be base64. */
export function textToFlash(text: string): Uint8Array {
  const body = text.replace(/=+$/, "")
  const out = new Uint8Array(Math.floor((body.length * 3) / 4))
  let bits = 0
  let held = 0
  let at = 0
  for (const c of body) {
    held = ((held << 6) | (VALUE.get(c) ?? 0)) & 0xffffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[at++] = (held >> bits) & 0xff
    }
  }
  return out
}
