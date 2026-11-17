/**
 * Planned sets are free text like "4" or "5–6". An exercise is done at min sets; max is how many set dots to show.
 * Without a number (logged, but no longer planned) one set counts as done.
 */
export function setRange(sets: string) {
  const [min = 1, max = min] = (sets.match(/\d+/g) ?? []).map(Number)
  return { min, max }
}

/** Sets per muscle group and week that count as enough: the 8–12 "goldilocks" zone. */
export const weeklyZone = { min: 8, max: 12 }

/** "0 / 1 set", "2 / 5–6 sets", "1 set" (no plan) */
export function setsLabel(setsDone: number, sets: string) {
  if (!sets) return `${setsDone} ${setsDone === 1 ? 'set' : 'sets'}`
  return `${setsDone} / ${sets} ${setRange(sets).max === 1 ? 'set' : 'sets'}`
}
