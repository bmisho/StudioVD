import type { PinSpec } from "@/core/schema/chip"
import { conductance, twoTerminal } from "../engine/stampKit"
import type { Stamper } from "../engine/types"

// What each kind of chip pin does to the circuit (PLAN 17.8), stamped with its derivatives so
// Newton sees how the pin answers. `value` is what the program set: a duty 0..1, volts or amps.

/** Volts by which a supply has built up to its quiescent current (a dead supply draws none). */
const WAKE_VOLTS = 0.1

const P = (port: string) => ({ port })
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** i = I·tanh(v/scale) from `a` to `b`: smooth, and nothing at 0 V. */
function saturating(s: Stamper, a: string, b: string, current: number, scale: number) {
  const t = Math.tanh((s.e(a) - s.e(b)) / scale)
  twoTerminal(s, a, b, current * t, (current * (1 - t * t)) / scale)
}

/**
 * A push-pull stage at duty d, averaged over its switching: v = d·V_high behind R. The high
 * side carries the pin's current for d of the time, the low side for the rest, so what the
 * supply gives is what the load and the resistance take. `feed` is the pin a fixed `vHigh` is
 * regulated down from: it gives the high side's current.
 */
export function pushPull(
  s: Stamper,
  key: string,
  gnd: string,
  pin: { supply?: string | undefined; feed?: string | undefined; vHigh: number; rOut: number },
  d: number
) {
  const g = 1 / pin.rOut
  const { supply } = pin
  const high = supply === undefined ? pin.vHigh : s.e(supply) - s.e(gnd)
  const i = (s.e(key) - s.e(gnd) - d * high) * g
  const slopes = (k: number) =>
    supply === undefined
      ? ([
          [P(key), k * g],
          [P(gnd), -k * g],
        ] as const)
      : ([
          [P(key), k * g],
          [P(gnd), k * g * (d - 1)],
          [P(supply), -k * g * d],
        ] as const)
  s.flow(key, i, slopes(1))
  const from = supply ?? pin.feed
  if (from === undefined) s.flow(gnd, -i, slopes(-1))
  else {
    s.flow(from, -d * i, slopes(-d))
    s.flow(gnd, (d - 1) * i, slopes(d - 1))
  }
}

/** A buffered voltage: what it sources comes from its supply, what it sinks goes to ground. */
function analogOut(
  s: Stamper,
  key: string,
  gnd: string,
  pin: { supply?: string | undefined; rOut: number },
  volts: number
) {
  const g = 1 / pin.rOut
  const { supply } = pin
  const rail = supply === undefined ? Infinity : Math.max(0, s.e(supply) - s.e(gnd))
  const target = supply === undefined ? volts : clamp(volts, 0, rail)
  const i = (s.e(key) - s.e(gnd) - target) * g
  // At the rail the output follows the supply.
  const follows = supply !== undefined && rail > 0 && volts > rail
  const slopes = (k: number) => [
    [P(key), k * g] as const,
    [P(gnd), follows ? 0 : -k * g] as const,
    ...(follows ? [[P(supply), -k * g] as const] : []),
  ]
  s.flow(key, i, slopes(1))
  s.flow(supply !== undefined && i < 0 ? supply : gnd, -i, slopes(-1))
}

export function stampPin(s: Stamper, key: string, pin: PinSpec, gnd: string, value: number): void {
  switch (pin.kind) {
    case "ground":
      return
    case "power":
      return saturating(s, key, gnd, pin.iq, WAKE_VOLTS)
    case "digitalIn":
      return conductance(s, key, (pin.pull === "up" ? pin.supply : undefined) ?? gnd, 1 / pin.r)
    case "analogIn":
      return conductance(s, key, gnd, 1 / pin.r)
    case "digitalOut": {
      const d = clamp(value, 0, 1)
      if (pin.drive === "openDrain") return conductance(s, key, gnd, (1 - d) / pin.rOut)
      return pushPull(s, key, gnd, pin, d)
    }
    case "analogOut":
      return analogOut(s, key, gnd, pin, value)
    case "currentSink":
      // tanh(2) = 0.96 of the current at the compliance voltage.
      return saturating(s, key, gnd, Math.max(0, value), pin.compliance / 2)
  }
}
