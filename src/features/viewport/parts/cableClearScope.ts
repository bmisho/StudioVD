import { Box3 } from "three"
import type { ClearPoint } from "@/core/connectors/cableClearance"
import type { PartObstacles } from "./partObstacles"

/**
 * One cable's clearance as last handed to its view: the obstacles it was built against and
 * the box every point it asked about reaches (each point, padded by the radius it asked with).
 */
export interface CableClearScope {
  /** The cable's own signature (its values and end frames), without the parts. */
  base: string
  /** What the view compares: changes only when the cable or the parts near it change. */
  signature: string
  clear: ClearPoint
  obstacles: PartObstacles
  reach: Box3
}

let generation = 0

/**
 * The scope to draw a cable with (0.2.2 clearance, kept to the parts it can meet). The last
 * scope is kept while the cable's own signature is unchanged and the obstacles meeting its
 * reach are the same parts at the same places: `clear` never consults a part whose box is
 * more than the radius from the point, so the clearance would ask the same questions and get
 * the same answers. Anything else (the cable changed, a part moved into, out of or within its
 * reach, a mesh near it loaded) starts a new scope with a new signature, and the view rebuilds.
 */
export function cableClearScope(
  last: CableClearScope | undefined,
  base: string,
  obstacles: PartObstacles
): CableClearScope {
  if (
    last &&
    last.base === base &&
    (last.obstacles === obstacles || last.obstacles.near(last.reach) === obstacles.near(last.reach))
  )
    return last
  const reach = new Box3()
  const clear: ClearPoint = (p, radius) => {
    const [x, y, z] = p
    reach.min.set(
      Math.min(reach.min.x, x - radius),
      Math.min(reach.min.y, y - radius),
      Math.min(reach.min.z, z - radius)
    )
    reach.max.set(
      Math.max(reach.max.x, x + radius),
      Math.max(reach.max.y, y + radius),
      Math.max(reach.max.z, z + radius)
    )
    return obstacles.clear(p, radius)
  }
  return { base, signature: `${base}|${++generation}`, clear, obstacles, reach }
}
