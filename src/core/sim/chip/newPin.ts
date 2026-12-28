import type { PinKind, PinSpec } from "@/core/schema/chip"

/** The pin kinds as people read them, in the order the chip maker lists them. */
export const PIN_KINDS: readonly { kind: PinKind; name: string; hint: string }[] = [
  { kind: "power", name: "Power in", hint: "The program reads its volts" },
  { kind: "ground", name: "Ground", hint: "What every other pin is measured against" },
  { kind: "digitalIn", name: "Digital in", hint: "The program reads true or false" },
  {
    kind: "digitalOut",
    name: "Digital out",
    hint: "The program sets true, false or a duty 0 to 1",
  },
  { kind: "analogIn", name: "Analog in", hint: "The program reads its volts" },
  { kind: "analogOut", name: "Analog out", hint: "The program sets its volts" },
  { kind: "currentSink", name: "Current sink", hint: "The program sets the amps it takes in" },
]

/**
 * A new pin of a kind with 5 V logic values to start from (typical, not any part's
 * datasheet), fed from `supply` when the chip has a power pin.
 */
export function newPin(kind: PinKind, supply: string | undefined): PinSpec {
  const from = supply === undefined ? {} : { supply }
  switch (kind) {
    case "power":
      return { kind, vMin: 4.5, vMax: 5.5, iq: 0.005 }
    case "ground":
      return { kind }
    case "digitalIn":
      return { kind, vil: 1.5, vih: 3, pull: "none", r: 1e6, ...from }
    case "digitalOut":
      return { kind, drive: "pushPull", vHigh: 5, rOut: 25, iMax: 0.02, ...from }
    case "analogIn":
      return { kind, r: 1e6 }
    case "analogOut":
      return { kind, rOut: 1, iMax: 0.1, ...from }
    case "currentSink":
      return { kind, compliance: 0.5 }
  }
}
