import { z } from "zod"

/** How a part is made or bought (PLAN 18.3), in the order the inspector lists them. */
export const MAKE_METHODS = [
  "fdm",
  "sla",
  "cnc",
  "laserCut",
  "sheetMetal",
  "offTheShelf",
  "other",
] as const
export type MakeMethod = (typeof MAKE_METHODS)[number]

/** One line of free text: no control characters (they would break CSV rows and tables). */
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "no control characters")

/**
 * A part's bill-of-materials record (scene.json v4, PLAN 18.3). Every field is optional; an
 * empty record is never stored. A cost without a currency is allowed (shown as such).
 */
export const PartBomSchema = z
  .object({
    partNumber: text(64).optional(),
    vendor: text(120).optional(),
    /** Price of one, in `currency`. */
    unitCost: z.number().min(0).max(1e9).optional(),
    /** ISO 4217 code. */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/, "a three-letter ISO 4217 code, such as EUR")
      .optional(),
    leadTimeDays: z.number().int().min(0).max(3650).optional(),
    method: z.enum(MAKE_METHODS).optional(),
    note: text(500).optional(),
  })
  .strict()
export type PartBom = z.infer<typeof PartBomSchema>
