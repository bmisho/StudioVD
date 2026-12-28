import type { ParamDef } from "@/core/schema"
import type { PinKind } from "@/core/schema/chip"

// Ready behaviours for a chip (PLAN 17.8): each writes ordinary program lines over the ports
// that play its roles, with its settings as block parameters (so every block can differ).

export interface TemplateRole {
  key: string
  name: string
  /** What the role reads or sets decides the pin kind a new pin for it gets. */
  use: "reads-bool" | "reads-volts" | "sets-level" | "sets-volts" | "sets-number" | "sets-amps"
  /** The port key a new pin for it gets. */
  port: string
  optional?: boolean
}

export interface ChipTemplate {
  id: string
  name: string
  summary: string
  roles: readonly TemplateRole[]
  params: readonly ParamDef[]
  /** Program lines; `p` gives a role's port key ("" when an optional one is left out). */
  program: (p: (role: string) => string) => string[]
}

const setting = (
  key: string,
  name: string,
  unit: string,
  value: number,
  min: number,
  max?: number
): ParamDef => ({
  key,
  name,
  unit,
  kind: "number",
  default: value,
  min,
  ...(max === undefined ? {} : { max }),
})

const IN: TemplateRole = { key: "in", name: "Input", use: "reads-bool", port: "IN" }
const OUT: TemplateRole = { key: "out", name: "Output", use: "sets-level", port: "OUT" }
const DELAY = setting("T", "Delay", "s", 1, 0)

export const CHIP_TEMPLATES: readonly ChipTemplate[] = [
  {
    id: "onDelay",
    name: "On-delay timer",
    summary: "The output turns on once the input has been on for the delay.",
    roles: [IN, OUT],
    params: [DELAY],
    program: (p) => [
      `t_on = ${p("in")} && prev(${p("in")}, false) ? prev(t_on, 0) + dt : 0`,
      `${p("out")} = ${p("in")} && t_on >= T - dt / 1000`,
    ],
  },
  {
    id: "offDelay",
    name: "Off-delay timer",
    summary: "The output follows the input on, and stays on for the delay after it goes off.",
    roles: [IN, OUT],
    params: [DELAY],
    program: (p) => [
      `t_off = ${p("in")} || prev(${p("in")}, false) ? 0 : min(prev(t_off, T) + dt, T)`,
      `${p("out")} = ${p("in")} || t_off < T - dt / 1000`,
    ],
  },
  {
    id: "astable",
    name: "Oscillator (astable)",
    summary: "Switches on and off by itself. Without a Time run it shows its average (duty).",
    roles: [OUT],
    params: [setting("P", "Period", "s", 1, 1e-6), setting("D", "Duty", "1", 0.5, 0, 1)],
    program: (p) => [`${p("out")} = dt > 0 ? (time + dt / 1000) % P < D * P : D`],
  },
  {
    id: "toggle",
    name: "Toggle (flip-flop)",
    summary: "Each time the input goes on, the output changes over.",
    roles: [IN, OUT],
    params: [],
    program: (p) => [
      `${p("out")} = rises(${p("in")}) ? !prev(${p("out")}, false) : prev(${p("out")}, false)`,
    ],
  },
  {
    id: "counter",
    name: "Counter",
    summary: "Counts how often the input goes on, starting over at N; reset sets it to 0.",
    roles: [
      IN,
      { key: "reset", name: "Reset", use: "reads-bool", port: "RST", optional: true },
      { key: "count", name: "Count", use: "sets-number", port: "COUNT" },
    ],
    params: [setting("N", "Counts to", "1", 10, 1)],
    program: (p) => {
      const n = p("count")
      const next = `(prev(${n}, 0) + (rises(${p("in")}) ? 1 : 0)) % N`
      return [`${n} = ${p("reset") ? `${p("reset")} ? 0 : ${next}` : next}`]
    },
  },
  {
    id: "comparator",
    name: "Comparator with hysteresis",
    summary: "On from the upper threshold up, off from the lower one down, unchanged between.",
    roles: [{ key: "in", name: "Input", use: "reads-volts", port: "VIN" }, OUT],
    params: [
      setting("VH", "Upper threshold", "V", 3, -1000, 1000),
      setting("VL", "Lower threshold", "V", 2, -1000, 1000),
    ],
    program: (p) => [
      `${p("out")} = ${p("in")} >= VH || (${p("in")} > VL && prev(${p("out")}, false))`,
    ],
  },
  {
    id: "regulator",
    name: "Voltage regulator",
    summary: "Holds the output voltage while its supply is far enough above it.",
    roles: [
      { key: "in", name: "Supply", use: "reads-volts", port: "VCC" },
      { key: "out", name: "Output", use: "sets-volts", port: "VOUT" },
    ],
    params: [
      setting("Vset", "Output voltage", "V", 5, 0, 1000),
      setting("Vdrop", "Dropout", "V", 2, 0, 1000),
    ],
    program: (p) => [`${p("out")} = max(0, min(Vset, ${p("in")} - Vdrop))`],
  },
  {
    id: "currentDriver",
    name: "Constant-current driver",
    summary: "Takes in a set current while enabled (an LED driver's low side).",
    roles: [
      { key: "enable", name: "Enable", use: "reads-bool", port: "EN" },
      { key: "out", name: "Output", use: "sets-amps", port: "LED" },
    ],
    params: [setting("Iset", "Current", "A", 0.02, 0, 1e4)],
    program: (p) => [`${p("out")} = ${p("enable")} ? Iset : 0`],
  },
]

export const findTemplate = (id: string): ChipTemplate | undefined =>
  CHIP_TEMPLATES.find((t) => t.id === id)

/** The pin kind a role's new pin gets; null is a data port. */
export const KIND_OF_USE: Readonly<Record<TemplateRole["use"], PinKind | null>> = {
  "reads-bool": "digitalIn",
  "reads-volts": "analogIn",
  "sets-level": "digitalOut",
  "sets-volts": "analogOut",
  "sets-number": null,
  "sets-amps": "currentSink",
}
