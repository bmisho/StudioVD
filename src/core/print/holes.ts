import { cylinderSenses } from "@/core/geometry/cylinderSense"
import type { FaceInfo } from "@/core/geometry/meshData"
import { cross, dot, scale, sub } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import { corner } from "./overhang"

export interface Hole {
  diameterMm: number
  /** Its faces' triangles, by index. */
  triangles: number[]
}

const BINS = 72
/** Part of the circle the faces have to go round: less is a fillet, a slot's end or a notch. */
const ROUND = 0.9
const SAME_LINE = 0.01

interface Bore {
  axis: Vec3
  point: Vec3
  radius: number
  bins: Uint8Array
  low: number
  high: number
  triangles: number[]
}

/** The round holes: cylinders seen from inside that go all the way round, halves put together. */
export function holesOf(
  mesh: { positions: Float32Array; indices: Uint32Array },
  faces: readonly FaceInfo[]
): Hole[] {
  const senses = cylinderSenses(mesh, faces)
  const bores: Bore[] = []
  faces.forEach((face, f) => {
    const { axis, point, radiusMm } = face
    if (senses[f] !== -1 || !axis || !point || !radiusMm) return
    const own: Bore = {
      axis,
      point,
      radius: radiusMm,
      bins: new Uint8Array(BINS),
      low: Infinity,
      high: -Infinity,
      triangles: [],
    }
    const last = Math.min(face.last, Math.floor(mesh.indices.length / 3) - 1)
    for (let t = face.first; t <= last; t++) own.triangles.push(t)
    const extent = own.triangles.flatMap((t) =>
      [0, 1, 2].map((k) => dot(sub(corner(mesh, 3 * t + k), point), axis))
    )
    for (const h of extent) {
      own.low = Math.min(own.low, h)
      own.high = Math.max(own.high, h)
    }
    const had = bores.find((b) => sameBore(b, own))
    const into = had ?? own
    for (const t of own.triangles) markArc(into, mesh, t)
    if (had) {
      had.triangles.push(...own.triangles)
      const shift = dot(sub(own.point, had.point), had.axis)
      const along = dot(own.axis, had.axis) > 0 ? 1 : -1
      for (const h of [own.low, own.high]) {
        had.low = Math.min(had.low, shift + along * h)
        had.high = Math.max(had.high, shift + along * h)
      }
    } else bores.push(own)
  })
  return bores
    .filter((b) => b.bins.reduce((s, v) => s + v, 0) >= ROUND * BINS)
    .map((b) => ({ diameterMm: 2 * b.radius, triangles: b.triangles }))
}

/** Two faces of one hole: the same line and radius, and no gap between them along it. */
function sameBore(a: Bore, b: Bore): boolean {
  if (Math.abs(a.radius - b.radius) > SAME_LINE || Math.abs(dot(a.axis, b.axis)) < 0.9999)
    return false
  const d = sub(b.point, a.point)
  const along = dot(d, a.axis)
  if (Math.hypot(...sub(d, scale(a.axis, along))) > SAME_LINE) return false
  const s = dot(a.axis, b.axis) > 0 ? 1 : -1
  const ends = [along + s * b.low, along + s * b.high]
  return Math.min(...ends) <= a.high + SAME_LINE && Math.max(...ends) >= a.low - SAME_LINE
}

/** Marks the part of the circle a triangle covers. */
function markArc(
  b: Bore,
  mesh: { positions: Float32Array; indices: Uint32Array },
  t: number
): void {
  const side: Vec3 = Math.abs(b.axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  const u = cross(b.axis, side)
  const v = cross(b.axis, u)
  const angles = [0, 1, 2].map((k) => {
    const d = sub(corner(mesh, 3 * t + k), b.point)
    return Math.atan2(dot(d, v), dot(d, u))
  })
  const first = angles[0] ?? 0
  // Each corner from the first, the short way round: a triangle never spans half the circle.
  const from = angles.map((a) => Math.atan2(Math.sin(a - first), Math.cos(a - first)))
  const bin = (a: number) => ((a / (2 * Math.PI)) * BINS + 4 * BINS) % BINS
  const [lo, hi] = [first + Math.min(...from), first + Math.max(...from)]
  const steps = Math.ceil(((hi - lo) / (2 * Math.PI)) * BINS * 2)
  for (let i = 0; i <= steps; i++) {
    const a = lo + ((hi - lo) * i) / Math.max(steps, 1)
    b.bins[Math.floor(bin(a)) % BINS] = 1
  }
}

/** Holes of one diameter together, the smallest first. */
export function byDiameter(holes: readonly Hole[]): { diameterMm: number; holes: Hole[] }[] {
  const out = new Map<string, { diameterMm: number; holes: Hole[] }>()
  for (const h of [...holes].sort((a, b) => a.diameterMm - b.diameterMm)) {
    const key = h.diameterMm.toFixed(2)
    const had = out.get(key)
    if (had) had.holes.push(h)
    else out.set(key, { diameterMm: h.diameterMm, holes: [h] })
  }
  return [...out.values()]
}
