import type { Block, Netlist } from "./netlist"
import { nodesOf } from "./wires"
import { num, type Diagnostic, type Instance, type Reader } from "./types"

// Limits (PLAN 19.3, 19.6): the least voltage a block's supply pins need, and what comes close
// to a limit, found by checking the same operating point against tightened ones.

interface SupplyPin {
  /** The parameter holding its minimum voltage; 0 is not set. */
  param: string
  port: string
  ground: string
}

const board = (...pins: [param: string, port: string][]): SupplyPin[] =>
  pins.map(([param, port]) => ({ param, port, ground: "gnd" }))
const driver = board(["minVoltage", "vm"])
const avr = board(["minVin", "vin"], ["minV5", "v5"])

const SUPPLY_PINS: Readonly<Record<string, SupplyPin[]>> = {
  "mcu.arduinoUno": avr,
  "mcu.arduinoNano": avr,
  "mcu.esp32": board(["minVin", "vin"], ["minV3", "v3"]),
  "mcu.pico": board(["minVsys", "vsys"], ["minV3", "v3"]),
  "driver.hBridge": driver,
  "driver.stepper": driver,
  "electromech.servo": [{ param: "minVoltage", port: "pos", ground: "neg" }],
}

/** Parameters that are a most (tightened down); supply pins and `vinMin` are a least. */
const MOST: Readonly<Record<string, string[]>> = {
  "electrical.battery": ["maxC"],
  "electrical.supply": ["currentLimit"],
  "electrical.converter": ["currentLimit", "vinMax"],
  "electrical.resistor": ["powerRating"],
  "electrical.capacitor": ["voltageRating"],
  "electrical.led": ["ifMax"],
  "electrical.fuse": ["rating"],
  "driver.hBridge": ["maxCurrent"],
  "cable.wire": ["maxAmps"],
}

/** Below this a supply pin is unwired or switched off, not browned out. */
const PIN_OFF = 0.5

const modelId = (block: Block) => block.def.simModel?.split("@")[0] ?? ""
const of = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined

/** Supply pins of a block with a minimum set: what each reads and needs, V. */
export function supplyPins(block: Block, r: Reader, inst: Instance = block.inst) {
  return (of(SUPPLY_PINS, modelId(block)) ?? []).flatMap(({ param, port, ground }) => {
    const least = num(inst, param)
    const name = block.def.ports.find((p) => p.key === port)?.name ?? port
    return least > 0 ? [{ port, name, least, volts: r.e(port) - r.e(ground) }] : []
  })
}

type Finding = Omit<Diagnostic, "nodes">

/** A block's own findings, and its supply pins below their minimum. */
export function findingsOf(block: Block, inst: Instance, r: Reader): Finding[] {
  const low = supplyPins(block, r, inst)
    .filter((p) => p.volts > PIN_OFF && p.volts < p.least)
    .map((p): Finding => ({
      code: "brownout",
      severity: "warning",
      message: `${inst.label}: ${p.name} is at ${p.volts.toPrecision(3)} V, below the ${p.least.toPrecision(3)} V it needs.`,
    }))
  return [...(block.behaviour.check?.(inst, r) ?? []), ...low]
}

function tightened(block: Block, margin: number): Instance {
  const params = { ...block.inst.params }
  const scale = (key: string, by: number) => {
    const v = params[key]
    if (typeof v === "number") params[key] = v * by
  }
  for (const key of of(MOST, modelId(block)) ?? []) scale(key, 1 - margin)
  for (const pin of of(SUPPLY_PINS, modelId(block)) ?? []) scale(pin.param, 1 + margin)
  if (modelId(block) === "electrical.converter") scale("vinMin", 1 + margin)
  return { ...block.inst, params, tightened: true }
}

const NEAR: Readonly<Record<string, string>> = {
  brownout: "its minimum voltage",
  "converter-off": "its minimum input voltage",
  "current-limit": "its current limit",
  blown: "its rating",
  rating: "a rating",
  "wire-current": "what its wire may carry",
}

/** What passes every limit as it is, but not with `margin` (0 to 1) taken off each. */
export function nearLimits(
  netlist: Netlist,
  readerOf: (block: Block) => Reader,
  margin: number
): Diagnostic[] {
  return netlist.blocks.flatMap((block) => {
    const r = readerOf(block)
    const over = new Set(findingsOf(block, block.inst, r).map((d) => d.code))
    const codes = new Set(findingsOf(block, tightened(block, margin), r).map((d) => d.code))
    return [...codes]
      .filter((code) => !over.has(code) && Object.hasOwn(NEAR, code))
      .map((code) => ({
        code,
        severity: "info" as const,
        message: `${block.inst.label} is within ${Number((margin * 100).toPrecision(3))} % of ${NEAR[code] ?? "a limit"}.`,
        nodes: nodesOf(block),
      }))
  })
}
