import type { PrintRun } from "@/store/session/printStore"

/** The places a print check found, as loose triangles: 9 numbers each, in part coordinates. */
export interface PrintMarks {
  support: Float32Array
  thin: Float32Array
  holes: Float32Array
}

/** Buffers never go in a store (CLAUDE.md §4); these last as long as the run they belong to. */
export const printMarks = new WeakMap<PrintRun, PrintMarks>()
