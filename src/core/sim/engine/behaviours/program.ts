import type { BlockDef, Domain } from "@/core/schema"
import { CONSERVED_DOMAINS } from "@/core/schema/schematic"
import { asNumber, type Behaviour } from "../types"
import { programCore } from "./programCore"

// Boards and black boxes (PLAN 11.5): their program runs as a signal block. It reads its
// inputs (a terminal reads its effort: volts, rad/s...) and parameters, and sets its outputs.
// Setting `I_<terminal>` makes the block take that flow at the terminal; it comes back out
// through the last terminal of the same domain the program leaves alone (GND, usually).

export function programBehaviour(def: BlockDef): Behaviour {
  const terminals = def.ports.filter((p) => CONSERVED_DOMAINS.has(p.domain))
  const handed = new Set([
    ...def.ports.filter((p) => p.direction === "out").map((p) => p.key),
    ...terminals.map((t) => `I_${t.key}`),
  ])
  return {
    ...programCore(def, {
      read: (_c, r, values) => {
        for (const t of terminals) values.set(t.key, r.e(t.key))
      },
      hand: (name) => (handed.has(name) ? name : null),
    }),
    stamp: (s, _c, r) => {
      const byDomain = new Map<Domain, string[]>()
      for (const t of terminals) byDomain.set(t.domain, [...(byDomain.get(t.domain) ?? []), t.key])
      for (const keys of byDomain.values()) {
        let sum = 0
        const free: string[] = []
        for (const key of keys) {
          const v = r.own(`I_${key}`)
          if (v === undefined) free.push(key)
          else {
            s.flow(key, asNumber(v), [])
            sum += asNumber(v)
          }
        }
        const back = free.at(-1) ?? keys.at(-1)
        if (back !== undefined && sum !== 0) s.flow(back, -sum, [])
      }
    },
  }
}
