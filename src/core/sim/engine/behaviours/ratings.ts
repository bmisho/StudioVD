/** Below this a resistance is an ideal short (a branch, not a huge conductance). */
export const SHORT = 1e-9

export const rated = (what: string, value: number, unit: string, limit: number) =>
  `${what} ${value.toPrecision(3)} ${unit} is over its ${limit.toPrecision(3)} ${unit} rating.`
