import type { Block } from "./netlist"

// Which driver turns which stepper (PLAN 26.2). The coils' currents say where a motor goes only
// within four full steps, and more than that pass between two solves; so a motor whose coils are
// on a driver's outputs is told how far that driver moved. The coils still carry the currents.

/** The input a motor gets its driver's moves on, and the output they come from, in full steps. */
export const MOVES = "#moves"

const MOTOR = "electromech.stepper@1"
const DRIVER = "driver.stepper@1"
const COILS = [
  ["aPos", "aNeg"],
  ["bPos", "bNeg"],
] as const

/** Nets joined by a wire in a cable are one conductor. */
function conductors(blocks: readonly Block[]): (net: number | undefined) => number {
  const to = new Map<number, number>()
  const root = (n: number): number => {
    const next = to.get(n)
    return next === undefined ? n : root(next)
  }
  for (const b of blocks) {
    if (!b.carried) continue
    const [x, y] = [root(b.nets.a ?? -1), root(b.nets.b ?? -1)]
    if (x !== y) to.set(x, y)
  }
  return (net) => root(net ?? -1)
}

export function linkSteppers(blocks: readonly Block[]): void {
  const motors = blocks.filter((b) => b.def.simModel === MOTOR)
  if (motors.length === 0) return
  const drivers = blocks.filter((b) => b.def.simModel === DRIVER)
  const at = conductors(blocks)
  /** The driver's coil on the motor's coil `k`, and whether its ends are swapped. */
  const coilOn = (motor: Block, driver: Block, k: 0 | 1) => {
    const [p, n] = [at(motor.nets[COILS[k][0]]), at(motor.nets[COILS[k][1]])]
    for (const [j, [dp, dn]] of COILS.entries()) {
      const [x, y] = [at(driver.nets[dp]), at(driver.nets[dn])]
      if (x === y) continue
      if (p === x && n === y) return { j, sign: 1 }
      if (p === y && n === x) return { j, sign: -1 }
    }
    return null
  }
  for (const motor of motors)
    for (const driver of drivers) {
      const [a, b] = [coilOn(motor, driver, 0), coilOn(motor, driver, 1)]
      if (!a || !b || a.j === b.j) continue
      motor.drivers[MOVES] = `${driver.inst.node}/${MOVES}`
      // One coil turned round, or the two swapped, and it runs the other way.
      motor.gains[MOVES] = a.sign * b.sign * (a.j === 0 ? 1 : -1)
    }
}
