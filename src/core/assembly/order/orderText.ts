import { dot } from "@/core/math/vec3"
import type { Vec3 } from "@/core/schema"
import type { AssemblyPlan, Leg } from "./plan"

/** Names in a sentence: "a", "a and b", "2 × a, b and c". */
export function listed(all: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const name of all) counts.set(name, (counts.get(name) ?? 0) + 1)
  const names = [...counts].map(([name, n]) => (n > 1 ? `${n} × ${name}` : name))
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`
}

const WAYS: readonly { axis: Vec3; from: string; back: string }[] = [
  { axis: [0, 1, 0], from: "from above", back: "down" },
  { axis: [0, -1, 0], from: "from below", back: "up" },
  { axis: [1, 0, 0], from: "from the right", back: "to the left" },
  { axis: [-1, 0, 0], from: "from the left", back: "to the right" },
  { axis: [0, 0, 1], from: "from the front", back: "to the back" },
  { axis: [0, 0, -1], from: "from the back", back: "to the front" },
]

/** How something goes in whose way out is `legs`: the last leg comes first. */
export function wayText(legs: readonly Leg[]): string {
  const near = (d: Vec3) => WAYS.find(({ axis }) => dot(axis, d) > 0.996)
  const [first, ...then] = [...legs].reverse()
  if (!first) return ""
  const start = near(first.out)?.from ?? "at an angle"
  return [start, ...then.map((l) => `then ${near(l.out)?.back ?? "along its mate"}`)].join(", ")
}

/** Each step in words, in order. */
export function stepTexts(plan: AssemblyPlan, name: (id: string) => string): string[] {
  const base = new Set(plan.base)
  return plan.steps.map(({ moves, legs, onto }) => {
    const what = listed(moves.map(name))
    const together = moves.length > 1 ? ", together" : ""
    // Built apart from the rest: say onto what.
    const apart = onto.some((id) => base.has(id)) ? "" : ` onto ${listed(onto.map(name))}, apart`
    return `${what}${together}${apart}, ${wayText(legs)}`
  })
}
