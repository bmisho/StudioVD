import { z } from "zod"
import { LocalKeySchema, NameSchema } from "./primitives"

// Chips (PLAN 17.8): a black box whose electrical pins each have a kind. The kind is the pin's
// circuit law and its rating checks (`core/sim/chip/pinLaws.ts`); the block's program sets
// only the values its outputs drive.

const volts = z.number().min(-1000).max(1000)
const ohms = z.number().min(1e-3).max(1e12)
const amps = z.number().min(0).max(1e4)

export const PinSpecSchema = z.discriminatedUnion("kind", [
  /** A supply: draws `iq`, plus what the outputs fed from it source. */
  z.object({ kind: z.literal("power"), vMin: volts, vMax: volts, iq: amps }).strict(),
  z.object({ kind: z.literal("ground") }).strict(),
  /** Read as a bool: true from `vih` up, false from `vil` down, unchanged between. */
  z
    .object({
      kind: z.literal("digitalIn"),
      vil: volts,
      vih: volts,
      pull: z.enum(["none", "up", "down"]),
      /** The pull resistor, or the input's own resistance to ground. */
      r: ohms,
      /** The power pin a pull-up goes to. */
      supply: LocalKeySchema.optional(),
    })
    .strict(),
  /** Set to a bool or a duty 0..1. Open-drain: true lets go of the pin, false pulls it down. */
  z
    .object({
      kind: z.literal("digitalOut"),
      drive: z.enum(["pushPull", "openDrain"]),
      /** High is this power pin's voltage; absent: `vHigh`. */
      supply: LocalKeySchema.optional(),
      vHigh: volts,
      rOut: ohms,
      iMax: amps,
    })
    .strict(),
  /** Read in volts against ground, through a resistance. */
  z.object({ kind: z.literal("analogIn"), r: ohms }).strict(),
  /** Set in volts; held between ground and its power pin when it names one. */
  z
    .object({
      kind: z.literal("analogOut"),
      supply: LocalKeySchema.optional(),
      rOut: ohms,
      iMax: amps,
    })
    .strict(),
  /** Set in amps taken in at the pin; needs about `compliance` volts to do it. */
  z
    .object({ kind: z.literal("currentSink"), compliance: z.number().min(0.001).max(1000) })
    .strict(),
])
export type PinSpec = z.infer<typeof PinSpecSchema>
export type PinKind = PinSpec["kind"]

const ConditionSchema = z.string().max(200)

/** How the program came to be, so the chip maker can open it again; `behaviour` is what runs. */
export const ChipLogicSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("program") }).strict(),
  z
    .object({
      kind: z.literal("template"),
      id: z.string().max(32),
      /** Which port plays each of the template's roles. */
      roles: z.record(LocalKeySchema, LocalKeySchema),
    })
    .strict(),
  z
    .object({
      kind: z.literal("machine"),
      /** The first state is where it starts. An output a state leaves out is 0. */
      states: z
        .array(
          z
            .object({ name: NameSchema, outputs: z.record(LocalKeySchema, ConditionSchema) })
            .strict()
        )
        .min(1)
        .max(16),
      /** Tried in order; `after` is the time in `from` it also needs, s. */
      transitions: z
        .array(
          z
            .object({
              from: z.number().int().min(0).max(15),
              to: z.number().int().min(0).max(15),
              when: ConditionSchema,
              after: z.number().min(0).max(1e9).optional(),
            })
            .strict()
        )
        .max(32),
    })
    .strict(),
])
export type ChipLogic = z.infer<typeof ChipLogicSchema>
export type MachineLogic = Extract<ChipLogic, { kind: "machine" }>

export const ChipSchema = z
  .object({ pins: z.record(LocalKeySchema, PinSpecSchema), logic: ChipLogicSchema })
  .strict()
export type Chip = z.infer<typeof ChipSchema>

export const pinOf = (chip: Chip | undefined, key: string): PinSpec | undefined =>
  chip && Object.hasOwn(chip.pins, key) ? chip.pins[key] : undefined

const DRIVEN: ReadonlySet<PinKind> = new Set(["digitalOut", "analogOut", "currentSink"])

/** Whether the chip's program sets this pin (rather than reading it). */
export function isDriven(chip: Chip | undefined, key: string): boolean {
  const pin = pinOf(chip, key)
  return pin !== undefined && DRIVEN.has(pin.kind)
}

/** What is wrong between a chip's pins and its block's ports, in words. */
export function chipProblems(
  chip: Chip,
  ports: readonly { key: string; domain: string }[]
): string[] {
  const problems: string[] = []
  const electrical = new Set(ports.filter((p) => p.domain === "electrical").map((p) => p.key))
  for (const key of electrical)
    if (!Object.hasOwn(chip.pins, key)) problems.push(`pin ${key} has no kind`)
  for (const [key, pin] of Object.entries(chip.pins)) {
    if (!electrical.has(key)) problems.push(`${key} is not an electrical pin`)
    if (pin.kind === "power" && pin.vMin > pin.vMax)
      problems.push(`${key}: the lowest supply voltage is above the highest`)
    if (pin.kind === "digitalIn" && pin.vil > pin.vih)
      problems.push(`${key}: the low level is above the high level`)
    if ("supply" in pin && pin.supply !== undefined && pinOf(chip, pin.supply)?.kind !== "power")
      problems.push(`${key}: ${pin.supply} is not a power pin`)
    if (pin.kind === "digitalIn" && pin.pull === "up" && pin.supply === undefined)
      problems.push(`${key}: a pull-up needs a power pin`)
  }
  const grounds = Object.values(chip.pins).filter((p) => p.kind === "ground").length
  if (electrical.size > 0 && grounds !== 1) problems.push("a chip has exactly one ground pin")
  if (chip.logic.kind === "machine") {
    const { states, transitions } = chip.logic
    if (transitions.some((t) => t.from >= states.length || t.to >= states.length))
      problems.push("a transition names a state that does not exist")
  }
  return problems
}
