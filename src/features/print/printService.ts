import type { Box3, BufferGeometry } from "three"
import { bedFit, type PrinterSize } from "@/core/print/bedFit"
import { byDiameter, holesOf } from "@/core/print/holes"
import { bestUp, corner, overhangsOf, UP_VECTORS, type BuildUp } from "@/core/print/overhang"
import { PRINT_LIMITS, type PrintProcess } from "@/core/print/printLimits"
import { holeSuits } from "@/core/print/screwHoles"
import type { FaceInfo } from "@/core/geometry/meshData"
import type { PartId, Vec3 } from "@/core/schema"
import { solidOf } from "@/features/motion/solid"
import { assetCache } from "@/features/viewport/parts/assetCache"
import { useDocumentStore } from "@/store/document/documentStore"
import { usePrintStore, type PrintRun } from "@/store/session/printStore"
import { printMarks, type PrintMarks } from "./printMarks"
import { thinWalls } from "./thinWalls"

// Runs a print check on the main thread, where the mesh and its BVH are, a few milliseconds at
// a time, as the motion check does.

const SLICE_MS = 10

export interface PrintSettings {
  process: PrintProcess
  /** Null picks the best of six. */
  up: BuildUp | null
  minWallMm: number
  printer: PrinterSize
}

/** A corner of a box's side towards `up`: its middle is where the move gizmo stands. */
const topCorner = (box: Box3, up: Vec3): Vec3 => [
  up[0] < 0 ? box.min.x : box.max.x,
  up[1] < 0 ? box.min.y : box.max.y,
  up[2] < 0 ? box.min.z : box.max.z,
]

export function* printCheck(
  { geometry, faces }: { geometry: BufferGeometry; faces: readonly FaceInfo[] },
  { process, up, minWallMm, printer }: PrintSettings
): Generator<
  number,
  { found: Omit<PrintRun, "part" | "asset" | "watertight">; marks: PrintMarks }
> {
  const positions = geometry.getAttribute("position").array
  const indices = geometry.getIndex()?.array
  const solid = solidOf(geometry)
  if (!(positions instanceof Float32Array) || !(indices instanceof Uint32Array) || !solid)
    throw new Error("the mesh cannot be read")
  const mesh = { positions, indices }
  const limits = PRINT_LIMITS[process]
  /** Triangles by index, as loose ones. */
  const loose = (triangles: readonly number[]) =>
    Float32Array.from(triangles.flatMap((t) => [0, 1, 2].flatMap((k) => corner(mesh, 3 * t + k))))
  yield 0
  const upNow = up ?? bestUp(mesh, limits.supportBelowDeg)
  yield 0
  const over = overhangsOf(mesh, UP_VECTORS[upNow], limits.supportBelowDeg)
  const fit = bedFit(mesh, UP_VECTORS[upNow], printer)
  yield 0
  const groups = byDiameter(holesOf(mesh, faces))
  const tooSmall = (d: number) => d < limits.minHoleMm - 0.01
  const small = groups.filter((g) => tooSmall(g.diameterMm)).flatMap((g) => g.holes)
  yield 0
  const thin = yield* thinWalls(solid, minWallMm)
  const found = {
    process,
    minWallMm,
    up: upNow,
    upVector: UP_VECTORS[upNow],
    arrowAt: topCorner(solid.box, UP_VECTORS[upNow]),
    best: up === null,
    fit,
    supportMm2: over.areaMm2,
    thinnestMm: thin.thinnestMm,
    holes: groups.map((g) => ({
      diameterMm: g.diameterMm,
      count: g.holes.length,
      suits: holeSuits(g.diameterMm, limits.heatSet),
      tooSmall: tooSmall(g.diameterMm),
    })),
  }
  const marks = {
    support: loose(over.triangles),
    thin: thin.positions,
    holes: loose(small.flatMap((h) => h.triangles)),
  }
  return { found, marks }
}

let token = 0

export function cancelPrintCheck(): void {
  token++
  usePrintStore.setState({ running: null })
}

export async function startPrintCheck(id: PartId, settings: PrintSettings): Promise<void> {
  const mine = ++token
  const { doc } = useDocumentStore.getState()
  const part = doc.parts[id]
  const asset = part && doc.assets[part.assetId]
  const loaded = asset && assetCache.getFor(asset)
  if (!part || !asset || !loaded) {
    usePrintStore.setState({ run: null, running: null, message: "Its mesh has not loaded yet." })
    return
  }
  usePrintStore.setState({ running: { part: id, progress: 0 }, run: null, message: null })
  try {
    const work = printCheck(loaded, settings)
    for (;;) {
      const until = performance.now() + SLICE_MS
      let step = work.next()
      while (!step.done && performance.now() < until) step = work.next()
      if (step.done) {
        const run = {
          ...step.value.found,
          part: id,
          asset: asset.id,
          watertight: asset.watertight !== false,
        }
        printMarks.set(run, step.value.marks)
        usePrintStore.setState({ running: null, run })
        return
      }
      usePrintStore.setState({ running: { part: id, progress: step.value } })
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (mine !== token) return
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    usePrintStore.setState({ running: null, message: `The check stopped: ${reason}` })
  }
}
