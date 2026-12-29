// What a switching pin amounts to over time (PLAN 25.2): its duty and the width of its pulses.
// The solver works with averages, so a PWM pin is measured over whole periods, never over a
// step, which would beat against them.

/** Slower than this (25 Hz) a pin is not PWM but going on and off: its level is what counts. */
const SLOWEST_PERIOD_S = 0.04

/** Without an edge for this many periods the switching has stopped. */
const STALE_PERIODS = 2

export interface PinReading {
  /** Share of the time it is high, 0 to 1. */
  duty: number
  /** Width of its repeating pulses, s; 0 when it does not repeat. */
  pulse: number
}

export class PinMeter {
  private level = false
  private rose = -1
  private width = 0
  private period = 0
  private edge = 0

  constructor(private readonly hz: number) {}

  /** The pin's level from cycle `now` on; true when it just rose. */
  set(high: boolean, now: number): boolean {
    if (high === this.level) return false
    this.level = high
    this.edge = now
    if (high) {
      this.period = this.rose >= 0 ? now - this.rose : 0
      this.rose = now
    } else this.width = now - this.rose
    return high
  }

  read(now: number): PinReading {
    const { period, width, hz } = this
    const repeating =
      period > 0 && period <= SLOWEST_PERIOD_S * hz && now - this.edge <= STALE_PERIODS * period
    return repeating
      ? { duty: Math.min(1, width / period), pulse: width / hz }
      : { duty: this.level ? 1 : 0, pulse: 0 }
  }
}
