// How warm something gets in still air when it keeps giving off the same heat (PLAN 23.2):
// natural convection and radiation from its outside, one temperature for the whole of it.

const STEFAN_BOLTZMANN = 5.670374419e-8 // W/(m²·K⁴), CODATA
const KELVIN = 273.15
/** Hotter than anything here survives; only bounds the search. */
const MOST_K = 5000

export interface Surface {
  areaM2: number
  /** Its height: warm air rises along it. */
  heightM: number
  emissivity: number
}

/**
 * Heat leaving a surface, W. Convection is the laminar vertical plate, h = 1.42 (ΔT / L)^¼
 * W/(m²·K) (Electronics Cooling, August 2001, table 1; it reads 3 to 6 % low), used for every
 * side: the top gives a little more and the underside less than half.
 */
export function heatLost({ areaM2, heightM, emissivity }: Surface, warm: number, air: number) {
  const dt = warm - air
  if (dt <= 0) return 0
  const convection = 1.42 * (dt / heightM) ** 0.25 * dt
  const radiation = emissivity * STEFAN_BOLTZMANN * ((warm + KELVIN) ** 4 - (air + KELVIN) ** 4)
  return areaM2 * (convection + radiation)
}

/** The temperature, °C, at which a surface in air at `air` °C gets rid of `watts`. */
export function steadyTemperature(surface: Surface, watts: number, air: number): number {
  if (watts <= 0) return air
  let [lo, hi] = [air, MOST_K]
  if (!(surface.areaM2 > 0) || !(surface.heightM > 0)) return hi
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (heatLost(surface, mid, air) < watts) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * A closed box with `watts` given off inside it: its wall, and the air in it. The heat crosses
 * twice, from the air to the wall and from the wall to the room. The wall itself is left out: 2 mm
 * of plastic adds less than a tenth.
 */
export function closedBox(box: Surface, watts: number, room: number) {
  const wall = steadyTemperature(box, watts, room)
  return { wall, air: steadyTemperature({ ...box, emissivity: 0.9 }, watts, wall) }
}
