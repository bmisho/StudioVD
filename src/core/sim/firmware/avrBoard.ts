import {
  adcConfig,
  AVRADC,
  AVRClock,
  AVREEPROM,
  avrInstruction,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  AVRWatchdog,
  clockConfig,
  CPU,
  EEPROMMemoryBackend,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  watchdogConfig,
} from "avr8js"
import { AVR_FLASH_BYTES } from "@/core/schema/firmware"
import { PinMeter, type PinReading } from "./pinMeter"

// An Uno or Nano running its compiled program (PLAN 25.2): the ATmega328P of avr8js with the
// pins, the ADC, the timers and the serial port tied to what is around the board.

const CLOCK_HZ = 16e6
const SRAM_BYTES = 2048
const EEPROM_BYTES = 1024
/** The last characters a program sent, kept for the serial monitor. */
export const SERIAL_KEPT = 2000

/** D0-D7, D8-D13, A0-A5: the pins of each port, by the board's pin number. */
const PORTS = [
  { config: portDConfig, first: 0, count: 8 },
  { config: portBConfig, first: 8, count: 6 },
  { config: portCConfig, first: 14, count: 6 },
] as const
export const PIN_COUNT = 20

/** What the program made of a pin: an input, one with its pull-up on, or an output. */
export type PinMode = "in" | "pull" | "out"

/** How often a pin rose, and how often each other pin was high as it did (a DIR beside a STEP). */
export interface Rises {
  count: number
  withHigh: Record<number, number>
}

interface Pin {
  n: number
  port: AVRIOPort
  config: (typeof PORTS)[number]["config"]
  bit: number
  meter: PinMeter
  /** What is around it: a level, or null when nothing is and its pull-up decides. */
  outside: boolean | null
  mode: PinMode
}

export class AvrBoard {
  /** The last of what the program sent, one character per byte. */
  serial = ""
  private readonly cpu: CPU
  private readonly adc: AVRADC
  private readonly pins: Pin[]
  private time = 0
  /** The output pins that are high, a bit each by the board's number. */
  private high = 0
  private rises: Record<number, Rises> = {}

  constructor(flash: Uint8Array) {
    const memory = new Uint8Array(AVR_FLASH_BYTES).fill(0xff)
    memory.set(flash.subarray(0, AVR_FLASH_BYTES))
    const cpu = new CPU(new Uint16Array(memory.buffer), SRAM_BYTES)
    this.cpu = cpu
    this.pins = PORTS.flatMap(({ config, first, count }) => {
      const port = new AVRIOPort(cpu, config)
      const pins = Array.from({ length: count }, (_, bit): Pin => {
        const meter = new PinMeter(CLOCK_HZ)
        return { n: first + bit, port, config, bit, meter, outside: null, mode: "in" }
      })
      port.addListener((value) => {
        for (const pin of pins) this.changed(pin, value)
      })
      return pins
    })
    for (const config of [timer0Config, timer1Config, timer2Config]) new AVRTimer(cpu, config)
    this.adc = new AVRADC(cpu, adcConfig)
    // Parts a sketch may use with nothing on the other end: they answer, so it does not hang.
    new AVREEPROM(cpu, new EEPROMMemoryBackend(EEPROM_BYTES))
    new AVRSPI(cpu, spiConfig, CLOCK_HZ)
    new AVRTWI(cpu, twiConfig, CLOCK_HZ)
    new AVRWatchdog(cpu, watchdogConfig, new AVRClock(cpu, CLOCK_HZ, clockConfig))
    new AVRUSART(cpu, usart0Config, CLOCK_HZ).onByteTransmit = (byte) => {
      this.serial = (this.serial + String.fromCharCode(byte)).slice(-SERIAL_KEPT)
    }
  }

  private changed(pin: Pin, value: number): void {
    const mask = 1 << pin.bit
    const high = (value & mask) !== 0
    const output = ((this.cpu.data[pin.config.DDR] ?? 0) & mask) !== 0
    const mode = output ? "out" : high ? "pull" : "in"
    if (output && high) this.high |= 1 << pin.n
    else this.high &= ~(1 << pin.n)
    if (pin.meter.set(output && high, this.cpu.cycles)) this.rose(pin.n)
    if (mode === pin.mode) return
    pin.mode = mode
    // A pull-up switched on reads high at once; what is around it says otherwise a step later.
    if (mode === "pull") pin.port.setPin(pin.bit, true)
    else if (mode === "in" && pin.outside === null) pin.port.setPin(pin.bit, false)
  }

  private rose(n: number): void {
    const r = (this.rises[n] ??= { count: 0, withHigh: {} })
    r.count++
    for (let q = 0; q < PIN_COUNT; q++)
      if (q !== n && (this.high >> q) & 1) r.withHigh[q] = (r.withHigh[q] ?? 0) + 1
  }

  /** The pins that rose since this was last asked, by the board's number. */
  takeRises(): Record<number, Rises> {
    const taken = this.rises
    this.rises = {}
    return taken
  }

  /** What is on pin `n` from outside; null for nothing. */
  setLevel(n: number, level: boolean | null): void {
    const pin = this.pins[n]
    if (!pin) return
    pin.outside = level
    pin.port.setPin(pin.bit, level ?? pin.mode === "pull")
  }

  /** The voltage on analog input `channel`, V. */
  setVolts(channel: number, volts: number): void {
    this.adc.channelValues[channel] = volts
  }

  /** The board's 5 V as it is now: what its ADC compares with. */
  setSupply(volts: number): void {
    this.adc.avcc = volts
    this.adc.aref = volts
  }

  /** Runs the program for `seconds` more. */
  run(seconds: number): void {
    this.time += seconds
    const { cpu } = this
    const until = Math.round(this.time * CLOCK_HZ)
    while (cpu.cycles < until) {
      avrInstruction(cpu)
      cpu.tick()
      if (cpu.pc >= AVR_FLASH_BYTES / 2) cpu.pc = 0 // past the end of the memory it starts over
    }
  }

  /** What pin `n` does now. */
  pin(n: number): PinReading & { mode: PinMode } {
    const pin = this.pins[n]
    return pin
      ? { mode: pin.mode, ...pin.meter.read(this.cpu.cycles) }
      : { mode: "in", duty: 0, pulse: 0 }
  }
}
