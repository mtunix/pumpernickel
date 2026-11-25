// The rules of the training log as pure functions, used by the server (training/log.ts) and the client (the Today
// page and the offline overlay), so a set means the same thing on both sides.

/**
 * Reps (or seconds) and kg of one done set, and the reps of the easier variation it ended with (exercises with one,
 * like pistols then box pistols); null = not noted.
 */
export type SetDetail = { setNumber: number; reps: number | null; weightKg: number | null; easierReps: number | null }
export type SetValues = Omit<SetDetail, 'setNumber'>

/**
 * Planned sets are free text like "4" or "5–6". An exercise is done at min sets; max is how many set dots to show.
 * Without a number (logged, but no longer planned) one set counts as done.
 */
export function setRange(sets: string) {
  const [min = 1, max = min] = (sets.match(/\d+/g) ?? []).map(Number)
  return { min, max }
}

/** Done: at least the lower end of the planned sets. */
export const isDone = (setsDone: number, sets: string) => setsDone >= setRange(sets).min

/** What a set may hold: reps a whole number 0–9,999, kg −500 (assisted) to 1,000. */
export const setLimits = { maxReps: 9999, minKg: -500, maxKg: 1000 }

export const isReps = (value: unknown): value is number | null =>
  value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= setLimits.maxReps)

export const isKg = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && value >= setLimits.minKg && value <= setLimits.maxKg)

const noted = (values: SetValues) => values.reps !== null || values.weightKg !== null || values.easierReps !== null

/** The details left when the sets done change: those of sets taken back go and don't reappear when done again. */
export const detailsWithin = (details: SetDetail[], setsDone: number) => details.filter((detail) => detail.setNumber <= setsDone)

/**
 * The details after noting one set: replaced, removed when nothing is noted, and dropped for a set that is not done
 * (a late write for a set taken back meanwhile is not kept for later). Sorted by set.
 */
export function withSetDetail(details: SetDetail[], setsDone: number, detail: SetDetail): SetDetail[] {
  const others = details.filter((d) => d.setNumber !== detail.setNumber)
  const kept = noted(detail) && detail.setNumber >= 1 && detail.setNumber <= setsDone
  return kept ? [...others, detail].sort((a, b) => a.setNumber - b.setNumber) : others
}

/**
 * Whether set a is a better record than set b: heavier wins, then more reps (or seconds), then more reps of the easier
 * variation. No kg noted counts as bodyweight (0 kg), so bodyweight exercises go by reps alone.
 */
export function beats(a: SetValues, b: SetValues) {
  const kgA = a.weightKg ?? 0
  const kgB = b.weightKg ?? 0
  if (kgA !== kgB) return kgA > kgB
  if ((a.reps ?? 0) !== (b.reps ?? 0)) return (a.reps ?? 0) > (b.reps ?? 0)
  return (a.easierReps ?? 0) > (b.easierReps ?? 0)
}

/** The best of the given sets with something noted (the first of equals); null when none has. */
export function bestOf<T extends SetValues>(sets: T[]): T | null {
  let best: T | null = null
  for (const set of sets) if (noted(set) && (best === null || beats(set, best))) best = set
  return best
}

/**
 * The set of a day that is a new personal record: the day's best, when it beats the best before that day. Null on the
 * first day with anything noted (there is nothing to beat yet).
 */
export function newRecord(details: SetDetail[], bestBefore: SetValues | null): SetDetail | null {
  const dayBest = bestOf(details)
  return dayBest && bestBefore && beats(dayBest, bestBefore) ? dayBest : null
}

/**
 * The hang timer of an exercise: hang `work` seconds (null: count up until stopped, for max holds), `reps` hangs per
 * set with `restRep` seconds between them (repeaters: 7 s on / 3 s off × 6), then `restSet` seconds before the next set.
 */
export type Timer = { work: number | null; reps: number; restRep: number; restSet: number }

const seconds = (value: unknown, min: number) => Number.isInteger(value) && Number(value) >= min && Number(value) <= 3600

export function isTimer(value: unknown): value is Timer {
  if (typeof value !== 'object' || value === null) return false
  const { work, reps, restRep, restSet } = value as Record<string, unknown>
  return (work === null || seconds(work, 1)) && Number.isInteger(reps) && Number(reps) >= 1 && Number(reps) <= 100 && seconds(restRep, 0) && seconds(restSet, 0)
}
