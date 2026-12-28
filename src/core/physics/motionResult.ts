import type { CableIssue } from "@/core/connectors/cableChecks"
import type { ConnectorId, MateId, PartId, Vec3 } from "@/core/schema"

// What a joint taken through its range ran into (PLAN 20.2), and how it is told.

export interface Clash {
  /** How deep, mm (a lower bound once deep), and where, in world coordinates. */
  depthMm: number
  at: Vec3
  a: PartId
  b: PartId
}
export interface CableTrouble {
  cable: ConnectorId
  issue: CableIssue
}

/** The joint at one coordinate. */
export interface MotionSample {
  q: number
  clashes: Clash[]
  cables: CableTrouble[]
  /** Coupled and linked joints past their limits. */
  overLimits: MateId[]
}

export interface MotionResult {
  samples: MotionSample[]
  /** What was already so at the design pose, and so is not counted in the samples. */
  before: Pick<MotionSample, "clashes" | "cables">
  /**
   * Parts of two joined bodies already in each other there: a shaft drawn in a solid housing.
   * Their overlap is how they are modelled, so they are not checked against each other.
   */
  fits: Clash[]
  /** Where nothing collides, around the design pose; its ends are the range's or a clash's. */
  free: { min: number; max: number; hitsMin: boolean; hitsMax: boolean }
  /** Where a linkage goes no further, short of the range asked for; null where it does not stop. */
  ends: { min: number | null; max: number | null }
  /** Moving parts, in the order the ghosts are drawn. */
  moving: PartId[]
}

/** One thing met on the way: the position it starts at, and where it is worst. */
export interface Meeting<T> {
  item: T
  /** Indices of the samples: the nearest to the design pose, and the worst. */
  first: number
  worst: number
}

/** Each trouble once per side of the design pose, the nearest to it first. */
function meetings<T>(
  { samples }: Pick<MotionResult, "samples">,
  zero: number,
  of: (s: MotionSample) => readonly { key: string; item: T; badness: number }[]
): Meeting<T>[] {
  const found = new Map<string, Meeting<T> & { badness: number }>()
  const near = samples.map((s, i) => ({ s, i })).sort((a, b) => far(a.s) - far(b.s))
  function far(s: MotionSample) {
    return Math.abs(s.q - zero)
  }
  for (const { s, i } of near)
    for (const { key, item, badness } of of(s)) {
      const side = `${Math.sign(s.q - zero)}|${key}`
      const had = found.get(side)
      if (!had) found.set(side, { item, first: i, worst: i, badness })
      else if (badness > had.badness) Object.assign(had, { item, worst: i, badness })
    }
  return [...found.values()].map(({ item, first, worst }) => ({ item, first, worst }))
}

export const clashMeetings = (r: Pick<MotionResult, "samples">, zero: number): Meeting<Clash>[] =>
  meetings(r, zero, (s) =>
    s.clashes.map((c) => ({ key: `${c.a}|${c.b}`, item: c, badness: c.depthMm }))
  )

const badness = (i: CableIssue): number =>
  i.kind === "short" ? i.byMm : i.kind === "bend" ? i.limitMm - i.insideMm : 0

export const cableMeetings = (
  r: Pick<MotionResult, "samples">,
  zero: number
): Meeting<CableTrouble>[] =>
  meetings(r, zero, (s) =>
    s.cables.map((c) => ({
      key: `${c.cable}|${c.issue.kind}`,
      item: c,
      badness: badness(c.issue),
    }))
  )
