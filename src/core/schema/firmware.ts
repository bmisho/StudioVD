import { z } from "zod"
import { NameSchema } from "./primitives"

/** Program memory of the ATmega328P on an Uno or a Nano. */
export const AVR_FLASH_BYTES = 32 * 1024

/** Boards whose compiled program StudioVD can run (PLAN 25.2). */
export const FIRMWARE_MODELS: ReadonlySet<string> = new Set([
  "mcu.arduinoUno@1",
  "mcu.arduinoNano@1",
])

/** A board's compiled program: the program memory from address 0, in base64. */
export const FirmwareSchema = z
  .object({
    /** The file it came from, for display. */
    name: NameSchema,
    flash: z
      .string()
      .min(4)
      .max(4 * Math.ceil(AVR_FLASH_BYTES / 3))
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  })
  .strict()
export type Firmware = z.infer<typeof FirmwareSchema>
