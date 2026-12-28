import type { MateId } from "@/core/schema"
import type { Linkage, TreeLink } from "./linkage"
import type { PhysicsCouplingModel, PhysicsJointModel, PhysicsModel } from "./modelTypes"

/** What has to be solved for when a joint moves (PLAN 21.1). */
export interface TakingPart {
  /** The tree joints that move: those driven, and those that share a loop with one that does. */
  active: ReadonlySet<TreeLink>
  /** The joints that close those loops. */
  used: ReadonlySet<PhysicsJointModel>
  /** Couplings between joints that are solved for, not driven. */
  gears: readonly PhysicsCouplingModel[]
  linkOf: ReadonlyMap<MateId, TreeLink>
}

/** The tree joints on the way between two nodes. */
function pathBetween(links: readonly TreeLink[], a: string, b: string): TreeLink[] {
  const up = new Map(links.map((l) => [l.child, l]))
  const chain = (n: string) => {
    const out: TreeLink[] = []
    for (let l = up.get(n); l; l = up.get(l.parent)) out.push(l)
    return out
  }
  const [x, y] = [chain(a), chain(b)]
  return [...x.filter((l) => !y.includes(l)), ...y.filter((l) => !x.includes(l))]
}

/** Which loops take part, or null when a coupled joint closes one of them. */
export function takingPart(
  model: PhysicsModel,
  { links, closing, node }: Linkage,
  rates: ReadonlyMap<MateId, number>
): TakingPart | null {
  const active = new Set<TreeLink>(links.filter((l) => rates.has(l.joint.mateId)))
  const linkOf = new Map(links.map((l) => [l.joint.mateId, l]))
  const loops = closing.map((j) => ({ j, path: pathBetween(links, node(j.bodyA), node(j.bodyB)) }))
  const used = new Set<PhysicsJointModel>()
  const gears = model.couplings.filter((c) => !rates.has(c.mateA))
  for (let grew = true; grew;) {
    grew = false
    for (const { j, path } of loops) {
      if (used.has(j) || !path.some((l) => active.has(l))) continue
      used.add(j)
      for (const l of path) active.add(l)
      grew = true
    }
    for (const c of gears) {
      const [a, b] = [linkOf.get(c.mateA), linkOf.get(c.mateB)]
      if (!a || !b || active.has(a) === active.has(b)) continue
      active.add(a).add(b)
      grew = true
    }
  }
  const coupled = new Set(model.couplings.flatMap((c) => [c.mateA, c.mateB]))
  return [...used].some((j) => coupled.has(j.mateId)) ? null : { active, used, gears, linkOf }
}
