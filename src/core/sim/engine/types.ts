import type { Medium, NodeId, ParamValue } from "@/core/schema"
import type { AvrBoard } from "../firmware/avrBoard"

// The simulation component interface (PLAN 12.1). Conserved ports carry an effort (V, rad/s,
// m/s, Pa) shared by their net and a flow (A, N·m, N, kg/s) summing to zero at it; signal
// ports carry values from an output to inputs. Units are SI throughout.

/** A signal value: a number (duty, pulse width, ADC counts, cd, lx...), a bool or text. */
export type SignalValue = number | boolean | string

/** An unknown of the conserved system a model refers to: a port's effort or a branch flow. */
export type Var =
  | { port: string }
  | { branch: number }
  /** A branch of another block: joints of one mechanism move each other (Phase 24). */
  | { branch: number; of: string }

/** Builds the Newton system at the current iterate (residuals and their derivatives). */
export interface Stamper {
  /** The effort of a port's net now (0 for a reference net). */
  e: (port: string) => number
  /** One of the instance's own branch unknowns now, or of the block `of`. */
  x: (branch: number, of?: string) => number
  /**
   * Adds `value` to what flows out of the port's net into this block, with its partial
   * derivatives. KCL: the flows out of a net sum to zero.
   */
  flow: (port: string, value: number, d: readonly (readonly [Var, number])[]) => void
  /** The residual of the instance's own equation `branch` (the extra unknown's row). */
  equation: (branch: number, value: number, d: readonly (readonly [Var, number])[]) => void
}

/** Read access to a solved operating point (and to signal inputs while evaluating). */
export interface Reader {
  e: (port: string) => number
  /** The flow into this block at a conserved port. */
  flow: (port: string) => number
  x: (branch: number) => number
  /** The value on a signal input, or undefined when nothing drives it. */
  input: (port: string) => SignalValue | undefined
  /** A value this block's own evaluation set (an output, a program's `I_` flow). */
  own: (key: string) => SignalValue | undefined
}

export type Severity = "error" | "warning" | "info"

/** A problem said in words, mapped back to the blocks it concerns (PLAN 12.2). */
export interface Diagnostic {
  code: string
  severity: Severity
  message: string
  nodes: NodeId[]
}

/** One block as the solver sees it. */
export interface Instance {
  node: NodeId
  label: string
  /** Parameter values with the model's defaults filled in. */
  params: Readonly<Record<string, ParamValue>>
  /** Memory carried from one solve to the next (relay contacts, a stalled servo...). */
  state: Record<string, SignalValue>
  /** A parsed program, for boards and black boxes. */
  program?: unknown
  /** The medium at each fluid port (its circuit's). */
  media?: Readonly<Record<string, Medium>>
  /** Where a time run is (Phase 17); absent in a steady solve. */
  clock?: Clock | undefined
  /** The worst case (PLAN 19.4): a motor or servo here is held still, whatever its load. */
  stalled?: boolean
  /** Power on (Phase 24): the circuit moves the parts, so a servo goes where it is told. */
  live?: boolean
  /** The joint in 3D this block stands for, as it moves now (Phase 24). */
  joint?: JointMotion | undefined
  /** Its circuit ports that something is wired to. */
  wired?: ReadonlySet<string>
  /** The chips running in this run (Phase 25); absent in a steady solve. */
  machines?: Machines | undefined
  /** Its limits are tightened by a margin, to find what is close to one (PLAN 19.6). */
  tightened?: boolean
}

/**
 * How a joint in 3D answers in the coming step (Phase 24): its speed would be `free` with nothing
 * from the circuit, and `give` more for every N·m (rad/s) or N (m/s) put on it, or on another
 * joint of the same mechanism: by the blocks that stand for them, its own included.
 */
export interface JointMotion {
  free: number
  give: Readonly<Record<string, number>>
}

/**
 * Boards running their compiled program (Phase 25), by block. A run owns them, unlike `state`:
 * a chip cannot be copied to another thread or into a result.
 */
export type Machines = Map<string, { program: string; board: AvrBoard }>

/** A time run's step (Phase 17): the time solved at and the step to the next, s. */
export interface Clock {
  time: number
  dt: number
}

/** What a model does in the solver. Every member is optional. */
export interface Behaviour {
  /** How many extra unknowns (branch flows) the instance adds. */
  branches?: (c: Instance) => number
  /** Ports whose nets are their domain's reference (ground, frame, atmosphere). */
  grounds?: readonly string[]
  /** Conserved part: residuals and Jacobian at the current iterate. */
  stamp?: (s: Stamper, c: Instance, r: Reader) => void
  /** Signal outputs from the inputs and the conserved solution. */
  evaluate?: (c: Instance, r: Reader) => Record<string, SignalValue>
  /** Before a solve: forgets memories that belong to one solve only. */
  begin?: (c: Instance) => void
  /** After a converged solve: update `state` (hysteresis); true when it changed. */
  settle?: (c: Instance, r: Reader) => boolean
  /**
   * Time runs only (Phase 17): after the solve at `clock.time` converged, carry `state` over
   * `clock.dt` to the next step (a tank's level, a timer's clock). Explicit: the step reads
   * the operating point just solved.
   */
  advance?: (c: Instance, r: Reader, clock: Clock) => void
  /** Ratings, stalls and other findings on the final operating point. */
  check?: (c: Instance, r: Reader) => Omit<Diagnostic, "nodes">[]
}

/**
 * What bindings bring in from 3D (PLAN 13.1): parameter values by block, values on inputs by
 * `node/port`, and inputs fed by another block's output times a gain (light paths).
 */
export interface Injected {
  params: Record<string, Record<string, ParamValue>>
  signals: Record<string, number>
  light: Record<string, { from: string; gain: number }>
  /** Power on (Phase 24): the joints in 3D that blocks stand for, by block. */
  joints?: Record<string, JointMotion>
}

export const NOTHING_INJECTED: Injected = { params: {}, signals: {}, light: {} }

/** A number parameter (with its default already filled in). */
export const num = (c: Instance, key: string): number => {
  const v = c.params[key]
  return typeof v === "number" ? v : 0
}

/** A bool parameter. */
export const flag = (c: Instance, key: string): boolean => c.params[key] === true

/** A signal value as a number (true is 1; text and nothing are 0). */
export const asNumber = (v: SignalValue | undefined): number =>
  typeof v === "number" ? v : v === true ? 1 : 0

/** A signal value as a bool (numbers above one half are true). */
export const asBool = (v: SignalValue | undefined): boolean =>
  typeof v === "boolean" ? v : typeof v === "number" ? v > 0.5 : false
