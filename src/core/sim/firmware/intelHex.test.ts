import { describe, expect, it } from "vitest"
import { FirmwareSchema } from "@/core/schema"
import { flashToText, textToFlash } from "./flash"
import { parseIntelHex } from "./intelHex"
import servoKnob from "./samples/servoKnob.hex?raw"

// Reading what the Arduino IDE exports (PLAN 25.1).

const END = ":00000001FF"
const message = (text: string) => {
  const r = parseIntelHex(text)
  return r.ok ? null : r.message
}

describe("Intel HEX", () => {
  it("reads the bytes where the records put them, gaps erased", () => {
    // The record of Intel's own specification format: 3 bytes at 0x0000, 1 at 0x0005.
    const r = parseIntelHex([":03000000010203F7", ":0100050009F1", END].join("\r\n"))
    expect(r.ok && [...r.flash]).toEqual([1, 2, 3, 0xff, 0xff, 9])
  })

  it("follows extended addresses", () => {
    const r = parseIntelHex([":0100000001FE", ":020000020010EC", ":0100000007F8", END].join("\n"))
    expect(r.ok && r.flash.length).toBe(0x101)
    expect(r.ok && r.flash[0x100]).toBe(7)
  })

  it("reads a compiled program and gives the same bytes back from the project", () => {
    const r = parseIntelHex(servoKnob)
    if (!r.ok) throw new Error(r.message)
    const text = flashToText(r.flash)
    expect(FirmwareSchema.safeParse({ name: "servoKnob.hex", flash: text }).success).toBe(true)
    expect(textToFlash(text)).toEqual(r.flash)
    for (const n of [1, 2, 3, 4]) {
      const bytes = r.flash.slice(0, n)
      expect(flashToText(bytes)).toBe(Buffer.from(bytes).toString("base64"))
      expect(textToFlash(flashToText(bytes))).toEqual(bytes)
    }
  })

  it("says what is wrong with a file it cannot use", () => {
    expect(message("void setup() {}")).toMatch(/not an Intel HEX file/)
    expect(message(":0100000001FE\n:0100010001FE\n" + END)).toMatch(/Line 2 is damaged/)
    expect(message(":0100000001FE")).toMatch(/stops before the end/)
    expect(message(END)).toMatch(/no program/)
    expect(message(":0180000001" + "7E\n" + END)).toMatch(/larger than the 32 KB/)
    expect(message(":017E0000017F".slice(0, 11) + "80\n" + END)).toMatch(/bootloader/)
    expect(message(END + "\n:0100000001FE")).toMatch(/after the end/)
  })
})
