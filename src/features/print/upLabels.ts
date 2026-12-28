import type { BuildUp } from "@/core/print/overhang"

/** By the part's own axes; the arrow in the 3D view shows which way that is. */
export const UP_LABELS: Readonly<Record<BuildUp, string>> = {
  "x+": "Its X axis up",
  "x-": "Its X axis down",
  "y+": "Its Y axis up",
  "y-": "Its Y axis down",
  "z+": "Its Z axis up",
  "z-": "Its Z axis down",
}
