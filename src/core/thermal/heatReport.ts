import { closedBox, steadyTemperature, type Surface } from "./cooling"
import { softeningOf } from "./surfaces"

// Every heated component's temperature, and what gives way at it (PLAN 23.3, 23.4).

export interface NamedMaterial {
  /** The part it is, or that it belongs to. */
  part: string
  material: string
  /** The built-in material it came from; null when it is one of the user's own or not set. */
  key: string | null
}

export interface HotBody {
  id: string
  name: string
  watts: Watts
  surface: Surface
  materials: NamedMaterial[]
  /** What it is mated to. */
  touches: NamedMaterial[]
  /** The closed box it is in, if it is in one. */
  box: string | null
}

export interface Box {
  id: string
  name: string
  surface: Surface
  materials: NamedMaterial[]
}

export interface Watts {
  now: number
  worst: number
}
export type HeatCase = keyof Watts

export interface HeatRow {
  id: string
  name: string
  watts: Watts
  celsius: Watts
  box: string | null
}

export interface BoxRow {
  id: string
  name: string
  watts: Watts
  wall: Watts
  air: Watts
}

export interface HeatFinding {
  /** Whether it is so as the circuit is set now, or only at worst. */
  when: HeatCase
  message: string
}

export interface HeatReport {
  roomC: number
  rows: HeatRow[]
  boxes: BoxRow[]
  findings: HeatFinding[]
}

const both = (of: (c: HeatCase) => number): Watts => ({ now: of("now"), worst: of("worst") })
const degrees = (c: number) => `${Math.round(c)} °C`

export function heatReport(
  bodies: readonly HotBody[],
  closed: readonly Box[],
  roomC: number
): HeatReport {
  const boxes = closed.map((b): BoxRow => {
    const inside = bodies.filter((h) => h.box === b.id)
    const watts = both((c) => inside.reduce((s, h) => s + h.watts[c], 0))
    const at = { now: closedBox(b.surface, watts.now, roomC), worst: closedBox(b.surface, watts.worst, roomC) } // prettier-ignore
    return { id: b.id, name: b.name, watts, wall: both((c) => at[c].wall), air: both((c) => at[c].air) } // prettier-ignore
  })
  const rows = bodies.map((h): HeatRow => {
    const air = boxes.find((b) => b.id === h.box)?.air ?? { now: roomC, worst: roomC }
    return {
      id: h.id,
      name: h.name,
      watts: h.watts,
      box: h.box,
      celsius: both((c) => steadyTemperature(h.surface, h.watts[c], air[c])),
    }
  })

  const findings: HeatFinding[] = []
  const judge = (
    at: Watts,
    of: readonly NamedMaterial[],
    say: (m: NamedMaterial, c: number) => string
  ) => {
    // prettier-ignore
    const said = new Set<string>()
    for (const m of of) {
      const soft = softeningOf(m.key)
      const when = !soft || at.worst < soft.celsius ? null : at.now >= soft.celsius ? "now" : "worst" // prettier-ignore
      if (!soft || !when || said.has(`${m.part}|${m.key}`)) continue
      said.add(`${m.part}|${m.key}`)
      findings.push({ when, message: `${say(m, at[when])} ${m.material} softens at about ${degrees(soft.celsius)}.` }) // prettier-ignore
    }
  }
  bodies.forEach((h, i) => {
    const at = rows[i]?.celsius
    if (!at) return
    judge(at, h.materials, (_m, c) => `${h.name} reaches ${degrees(c)}.`)
    judge(at, h.touches, (m, c) => `${h.name} reaches ${degrees(c)} on ${m.part}.`)
  })
  closed.forEach((b, i) => {
    const at = boxes[i]?.wall
    if (at) judge(at, b.materials, (_m, c) => `The wall of ${b.name} reaches ${degrees(c)}.`)
  })
  findings.sort((a, b) => Number(a.when === "worst") - Number(b.when === "worst"))
  rows.sort((a, b) => b.celsius.worst - a.celsius.worst)
  return { roomC, rows, boxes, findings }
}
