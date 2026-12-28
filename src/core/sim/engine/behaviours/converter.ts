import { num, type Behaviour, type Instance, type Reader, type Stamper, type Var } from "../types"
import { rated } from "./ratings"

// Switching converter (PLAN 19.1), averaged over its switching: no ripple. The output is held
// at its set voltage and the input supplies the output's power over the efficiency, plus the
// quiescent current. The branch is the current into the output pin (minus what it delivers).
//
// Constant power from a sagging source has two answers or none, so what happens is a state:
// `off` (too little input), `on`, `limited` (output current limit) or `blocked` (something
// else holds the output higher; nothing flows back).

const P = (port: string): Var => ({ port })
const OUT: Var = { branch: 0 }

const mode = (c: Instance) => String(c.state.mode ?? "off")

/** The least input it runs from; a floor keeps the input's law finite with none set. */
const inputFloor = (c: Instance) => Math.max(num(c, "vinMin"), 0.1)

/**
 * Where the input counts as collapsed: under the least input, or under half its unloaded voltage
 * (`open`). Behind a resistance, constant power has its working answer above that half; the one
 * below is where no real converter stays.
 */
const knee = (c: Instance) => Math.max(inputFloor(c), Number(c.state.open ?? 0) / 2)
const ENOUGH = 1 - 1e-6

/** What the output is held at, and how that moves with the input. */
function target(c: Instance, vin: number): { v: number; slope: number } {
  const set = num(c, "vout")
  // A buck cannot give more than its input, nor a boost less: they pass it through.
  const through =
    c.params.topology === "buck" ? vin < set : c.params.topology === "boost" && vin > set
  return through ? { v: vin, slope: 1 } : { v: set, slope: 0 }
}

/**
 * Input current for the power leaving the output. Below the knee it falls with the
 * voltage instead of rising, so an overloaded source settles low (then `off`), never nowhere.
 */
function inputCurrent(s: Stamper, c: Instance, vin: number): void {
  const vm = knee(c)
  const eff = num(c, "efficiency")
  const vo = s.e("out") - s.e("gnd")
  const delivers = -s.x(0)
  const p = Math.max(0, vo * delivers) / eff
  const per = vin >= vm ? 1 / vin : vin / (vm * vm)
  const dPer = vin >= vm ? -1 / (vin * vin) : 1 / (vm * vm)
  const idle = num(c, "quiescent")
  const share = Math.min(1, vin / vm)
  const i = p * per + idle * share
  const dVin = p * dPer + (vin < vm ? idle / vm : 0)
  const flowing = p > 0 ? per / eff : 0
  const d: [Var, number][] = [
    [P("vin"), dVin],
    [P("out"), flowing * delivers],
    [P("gnd"), -dVin - flowing * delivers],
    [OUT, -flowing * vo],
  ]
  s.flow("vin", i, d)
  s.flow(
    "gnd",
    -i,
    d.map(([v, x]) => [v, -x] as const)
  )
}

const inputOf = (r: Pick<Reader, "e">) => r.e("vin") - r.e("gnd")
const outputOf = (r: Pick<Reader, "e">) => r.e("out") - r.e("gnd")

function nextMode(c: Instance, r: Reader): string {
  const vin = inputOf(r)
  const now = mode(c)
  if (now === "off")
    return vin >= inputFloor(c) * ENOUGH && Number(c.state.trips ?? 0) < 2 ? "on" : "off"
  if (vin < knee(c) * ENOUGH) return "off"
  const [v, held] = [outputOf(r), target(c, vin).v]
  if (now === "limited") return v > held ? "on" : now
  if (now === "blocked") return v < held ? "on" : now
  const limit = num(c, "currentLimit")
  if (limit > 0 && -r.x(0) > limit * (1 + 1e-9)) return "limited"
  return r.x(0) > 1e-9 ? "blocked" : "on"
}

export const converter: Behaviour = {
  branches: () => 1,
  begin: (c) => {
    delete c.state.trips
    delete c.state.sag
  },
  stamp: (s, c) => {
    const i = s.x(0)
    s.flow("out", i, [[OUT, 1]])
    s.flow("gnd", -i, [[OUT, -1]])
    const now = mode(c)
    const vin = inputOf(s)
    if (now === "off" || now === "blocked") {
      s.equation(0, i, [[OUT, 1]])
      if (now === "off") return
    } else if (now === "limited") s.equation(0, i + num(c, "currentLimit"), [[OUT, 1]])
    else {
      const held = target(c, vin)
      s.equation(0, outputOf(s) - held.v, [
        [P("out"), 1],
        [P("vin"), -held.slope],
        [P("gnd"), held.slope - 1],
      ])
    }
    inputCurrent(s, c, vin)
  },
  settle: (c, r) => {
    const was = mode(c)
    const next = nextMode(c, r)
    if (next === was) return false
    c.state.mode = next
    if (was === "off") c.state.open = inputOf(r)
    // It starts, pulls its source down and stops: twice is enough to know it cannot run.
    if (next === "off") {
      c.state.trips = Number(c.state.trips ?? 0) + 1
      c.state.sag = inputOf(r)
    }
    return true
  },
  check: (c, r) => {
    const found: ReturnType<NonNullable<Behaviour["check"]>> = []
    const add = (code: string, message: string) =>
      found.push({ code, severity: "warning", message: `${c.label}: ${message}` })
    const [vin, vout, set] = [inputOf(r), outputOf(r), num(c, "vout")]
    const [low, high] = [num(c, "vinMin"), num(c, "vinMax")]
    const sag = Number(c.state.sag)
    if (Number(c.state.trips ?? 0) >= 2)
      add(
        "converter-off",
        `cannot run its load, which pulls the input down to ${sag.toPrecision(3)} V${sag < low ? ` (it needs ${low.toPrecision(3)} V)` : ""}.`
      )
    else if (vin < low * ENOUGH && vin > 0.1)
      add(
        "converter-off",
        `input ${vin.toPrecision(3)} V is below the ${low.toPrecision(3)} V it needs.`
      )
    if (high > 0 && vin > high) add("rating", rated("input", vin, "V", high))
    const limit = num(c, "currentLimit")
    if (mode(c) === "limited" || (c.tightened && limit > 0 && -r.x(0) > limit))
      add(
        "current-limit",
        `at its ${limit.toPrecision(3)} A limit, its output is ${vout.toPrecision(3)} V.`
      )
    else if (mode(c) === "on" && Math.abs(target(c, vin).v - set) > 1e-3 * set)
      add(
        "out-of-range",
        c.params.topology === "buck"
          ? `a buck cannot step ${vin.toPrecision(3)} V up to ${set.toPrecision(3)} V.`
          : `a boost cannot step ${vin.toPrecision(3)} V down to ${set.toPrecision(3)} V.`
      )
    return found
  },
}
