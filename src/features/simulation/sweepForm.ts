import type { NodeId, ParamDef, SceneDocument } from "@/core/schema"
import { rangeValues, type SweepAxis, type SweepSpec } from "@/core/sim/analysis/sweep"
import { paramDefsOf } from "@/core/sim/models/registry"
import { effectiveParam } from "@/core/sim/params"
import { formatSi, parseSi } from "@/core/sim/siText"

// The sweep dialog's text fields, and the sweep they ask for (PLAN 19.6).

export interface AxisForm {
  node: string
  param: string
  from: string
  to: string
  count: string
  /** Values typed one by one; used instead of the range when not blank. */
  list: string
}

export interface SweepFormState {
  first: AxisForm
  /** A second parameter makes a grid. */
  second: AxisForm | null
  /** Percent. */
  margin: string
  stalled: boolean
}

export const EMPTY_AXIS: AxisForm = { node: "", param: "", from: "", to: "", count: "10", list: "" }
export const EMPTY_SWEEP: SweepFormState = {
  first: EMPTY_AXIS,
  second: null,
  margin: "10",
  stalled: false,
}

type Doc = Pick<SceneDocument, "schematic">

const defOf = (doc: Doc, id: string) => {
  const node = Object.hasOwn(doc.schematic.nodes, id)
    ? doc.schematic.nodes[id as NodeId]
    : undefined
  const def = node ? doc.schematic.blockDefs[node.blockDefId] : undefined
  return node && def ? { node, def } : null
}

/** A block's number parameters. */
export function numberParams(doc: Doc, id: string): ParamDef[] {
  const found = defOf(doc, id)
  return found ? paramDefsOf(found.def).filter((p) => p.kind === "number") : []
}

/** Blocks with a number to sweep, by name. */
export const sweepBlocks = (doc: Doc) =>
  Object.values(doc.schematic.nodes)
    .filter((n) => numberParams(doc, n.id).length > 0)
    .map((n) => ({ id: n.id, label: n.label }))
    .sort((a, b) => a.label.localeCompare(b.label))

/** A parameter picked: the range starts from half to double its value now. */
export function pickParam(doc: Doc, axis: AxisForm, param: string): AxisForm {
  const found = defOf(doc, axis.node)
  const def = numberParams(doc, axis.node).find((p) => p.key === param)
  if (!found || !def) return { ...axis, param }
  const now = Number(effectiveParam(def, found.node.paramValues))
  const within = (v: number) => Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, v))
  const [from, to] = now === 0 ? [0, 1] : [now / 2, now * 2]
  return { ...axis, param, from: formatSi(within(from)), to: formatSi(within(to)) }
}

/** The values an axis asks for; NaN among them when a field is not a number. */
export function axisValues(a: AxisForm): number[] {
  const listed = a.list.split(/[;\s]+/).filter(Boolean)
  if (listed.length > 0) return [...new Set(listed.map(parseSi))]
  const count = Number(a.count)
  if (!Number.isInteger(count) || count < 1) return [NaN]
  // Refused by the limits afterwards; never build a million values first.
  return rangeValues(parseSi(a.from), parseSi(a.to), Math.min(count, 10_000))
}

export function sweepSpec(form: SweepFormState): SweepSpec {
  const axis = (a: AxisForm): SweepAxis => ({ node: a.node, param: a.param, values: axisValues(a) })
  const percent = Number(form.margin.replace(",", "."))
  return {
    axes: [axis(form.first), ...(form.second ? [axis(form.second)] : [])],
    margin: Number.isFinite(percent) ? Math.min(0.9, Math.max(0, percent / 100)) : 0,
    stalled: form.stalled,
  }
}

/** `Battery 1 Voltage (V)`: an axis said in full. */
export function axisName(doc: Doc, axis: SweepAxis): string {
  const def = numberParams(doc, axis.node).find((p) => p.key === axis.param)
  const unit = def?.unit && def.unit !== "1" ? ` (${def.unit})` : ""
  return `${defOf(doc, axis.node)?.node.label ?? "?"} ${def?.name ?? axis.param}${unit}`
}
