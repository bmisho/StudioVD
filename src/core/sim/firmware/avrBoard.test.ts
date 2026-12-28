import { describe, expect, it } from "vitest"
import { AvrBoard, SERIAL_KEPT } from "./avrBoard"
import { parseIntelHex } from "./intelHex"
import { PinMeter } from "./pinMeter"
import servoKnob from "./samples/servoKnob.hex?raw"

// The chip against what its program is written to do (samples/servoKnob.c, PLAN 25.6).

function board(): AvrBoard {
  const r = parseIntelHex(servoKnob)
  if (!r.ok) throw new Error(r.message)
  return new AvrBoard(r.flash)
}

describe("an Uno running its program", () => {
  it("sends a servo the pulse its knob asks for", () => {
    const b = board()
    for (const [volts, us] of [
      [0, 1000],
      [2.5, 1000 + (512 * 1000) / 1023],
      [5, 2000],
    ] as const) {
      b.setVolts(0, volts)
      b.run(0.1)
      const { mode, pulse, duty } = b.pin(9)
      expect(mode).toBe("out")
      expect(Math.abs(pulse * 1e6 - us)).toBeLessThan(1.5)
      expect(duty).toBeCloseTo(us / 20000, 3)
    }
  })

  it("measures a PWM pin over whole periods, however short the step", () => {
    const b = board()
    b.run(0.05)
    for (let i = 0; i < 20; i++) {
      b.run(1 / 1700) // about half a period of its 976 Hz
      expect(b.pin(5).duty).toBeCloseTo(0.25, 2)
    }
  })

  it("reads a button against its pull-up", () => {
    const b = board()
    expect(b.pin(2).mode).toBe("in")
    b.run(0.01)
    expect(b.pin(2).mode).toBe("pull")
    expect(b.pin(13).duty).toBe(0) // nothing on D2: the pull-up holds it high
    b.setLevel(2, false)
    b.run(0.01)
    expect(b.pin(13).duty).toBe(1)
    b.setLevel(2, null)
    b.run(0.01)
    expect(b.pin(13).duty).toBe(0)
  })

  it("keeps time: half a second off, half a second on", () => {
    const b = board()
    b.run(0.49)
    expect(b.pin(7)).toEqual({ mode: "out", duty: 0, pulse: 0 })
    b.run(0.02)
    expect(b.pin(7)).toEqual({ mode: "out", duty: 1, pulse: 0 })
    b.run(0.5)
    expect(b.pin(7).duty).toBe(0)
  })

  it("keeps the last of what it says on the serial port", () => {
    const b = board()
    b.setVolts(0, 2.5)
    b.run(0.35)
    expect(b.serial).toBe("knob 512\r\n".repeat(3))
    b.serial = "x".repeat(SERIAL_KEPT)
    b.run(0.1)
    expect(b.serial).toHaveLength(SERIAL_KEPT)
    expect(b.serial.endsWith("knob 512\r\n")).toBe(true)
  })

  it("starts over at the end of its memory instead of running away", () => {
    const b = new AvrBoard(new Uint8Array([0, 0]))
    b.run(0.01)
    expect(b.pin(13)).toEqual({ mode: "in", duty: 0, pulse: 0 })
  })
})

describe("the pin meter", () => {
  it("shows a slow blink as on and off, and a stopped PWM as its level", () => {
    const m = new PinMeter(1000)
    for (let t = 0; t < 1000; t += 200) {
      m.set(true, t)
      expect(m.read(t + 50)).toEqual({ duty: 1, pulse: 0 })
      m.set(false, t + 100)
      expect(m.read(t + 150)).toEqual({ duty: 0, pulse: 0 })
    }
    for (let t = 2000; t < 2100; t += 10) {
      m.set(true, t)
      m.set(false, t + 3)
    }
    expect(m.read(2095)).toEqual({ duty: 0.3, pulse: 0.003 })
    expect(m.read(2200)).toEqual({ duty: 0, pulse: 0 })
  })
})
