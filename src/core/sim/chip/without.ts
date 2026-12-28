/** A copy of a record without one of its keys. */
export const without = <T extends object, K extends string>(record: T, key: K): Omit<T, K> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key)) as Omit<T, K>
