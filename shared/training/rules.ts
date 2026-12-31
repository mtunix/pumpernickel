// The rules of the training log as pure functions, used by the server (server/training/) and the client (the Today
// page and the offline overlay), so a set means the same thing on both sides.
import { formatNumber } from '../units.ts'
import { type BandOrder, bandOrderOf, combinationStrength, compareHelp, type Band } from './bands.ts'

/**
 * Reps (or seconds) and kg of one done set, the reps of the easier variation it ended with (exercises with one, like
 * pistols then box pistols), and the reps done within its seconds (held exercises that count them, like side plank
 * hip dips); null = not noted. Exercises with bands note the bands used instead of kg: their ids, sorted
 * (shared/training/bands.ts); missing on what was read or queued before sets had bands.
 */
export type SetDetail = {
  setNumber: number
  reps: number | null
  weightKg: number | null
  easierReps: number | null
  timedReps: number | null
  bands?: number[] | null
}
export type SetValues = Omit<SetDetail, 'setNumber'>

/**
 * Planned sets are free text like "4" or "5–6". An exercise is done at min sets; max is how many set dots to show.
 * Without a number (logged, but no longer planned) one set counts as done. Written downwards ("4–2") it is no range:
 * the first number counts.
 */
export function setRange(sets: string) {
  const [min = 1, max = min] = (sets.match(/\d+/g) ?? []).map(Number)
  return { min, max: Math.max(min, max) }
}

/** What Today asks per set (exercises.track): nothing, reps, reps and kg, reps and bands, both; or a session's boulders. */
export const tracks = ['sets', 'amount', 'weighted', 'bands', 'weighted_bands', 'climbs'] as const
export type Track = (typeof tracks)[number]

/** The tracks whose sets say nothing about progress: no next step, no stall, no "weaker" and no new best in the check-in. */
const unrankedTracks: readonly string[] = ['sets', 'climbs']

/** Whether what an exercise logs per set can go up. */
export const isRanked = (track: string) => !unrankedTracks.includes(track)

/** The planned reps (or seconds) as a range: "4–8", "8-12 per leg", "10 s, 3 min rest" (10–10). Null for "hold", "~10 min". */
export function repRange(reps: string) {
  const match = reps.match(/^\s*(\d+)(?:\s*[–-]\s*(\d+))?/)
  if (!match) return null
  const min = Number(match[1])
  const max = match[2] ? Number(match[2]) : min
  return max >= min && min > 0 ? { min, max } : null
}

/**
 * The range the next-step hint (client/training/progression.ts) holds the last session's sets against, for an exercise
 * planned with these reps; null when it gives none. The check-in names no stall then either.
 */
export const hintRange = (plannedReps: string, track: string, last: readonly Pick<SetDetail, 'reps'>[]) =>
  isRanked(track) && last.some((set) => set.reps !== null) ? repRange(plannedReps) : null

/** Done: at least the lower end of the planned sets. */
export const isDone = (setsDone: number, sets: string) => setsDone >= setRange(sets).min

/** What a set may hold: reps a whole number 0–9,999, kg −500 (assisted) to 1,000; and how many sets a day may have done. */
export const setLimits = { maxReps: 9999, minKg: -500, maxKg: 1000, maxSets: 9999 }

/** The sets done of an exercise on a day: a whole number 0–9,999. */
export const isSetsDone = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= setLimits.maxSets

export const isReps = (value: unknown): value is number | null =>
  value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= setLimits.maxReps)

export const isKg = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && value >= setLimits.minKg && value <= setLimits.maxKg)

/** Whether a set has anything noted; its bands as their ids or as their column holds them. */
export const noted = (values: Partial<Omit<SetValues, 'bands'>> & { bands?: number[] | string | null }) =>
  [values.reps, values.weightKg, values.easierReps, values.timedReps].some((value) => value !== null && value !== undefined) || !!values.bands?.length

/** Nothing noted. */
export const noValues: Required<SetValues> = { reps: null, weightKg: null, easierReps: null, timedReps: null, bands: null }

/** What a set holds, picked out of anything that has it (with its number, its date, …); what is missing there is null. */
export const setValuesOf = ({ reps = null, weightKg = null, easierReps = null, timedReps = null, bands = null }: Partial<SetValues>): Required<SetValues> => ({
  reps,
  weightKg,
  easierReps,
  timedReps,
  bands,
})

/** The details left when the sets done change: those of sets taken back go and don't reappear when done again. */
export const detailsWithin = (details: SetDetail[], setsDone: number) => details.filter((detail) => detail.setNumber <= setsDone)

/**
 * The details after noting one set: replaced, removed when nothing is noted, and dropped for a set that is not done
 * (a late write for a set taken back meanwhile is not kept for later) or no set's (1.5, which Postgres would store as
 * set 2). Sorted by set.
 */
export function withSetDetail(details: SetDetail[], setsDone: number, detail: SetDetail): SetDetail[] {
  const others = details.filter((d) => d.setNumber !== detail.setNumber)
  const kept = noted(detail) && Number.isInteger(detail.setNumber) && detail.setNumber >= 1 && detail.setNumber <= setsDone
  return kept ? [...others, detail].sort((a, b) => a.setNumber - b.setNumber) : others
}

/**
 * A setting that makes an exercise harder without kg, kept per day rather than per set: the distance of the feet on
 * pike push-ups, a box height. `harder` says which way is harder: 'less' (feet closer) or 'more' (a higher box).
 * Its value applies from the day it was set until it is changed (training/setting.ts). `step`, if given, is how far one
 * level-up goes (5 cm): the next-step hint then suggests the value.
 */
export type Setting = { name: string; unit: string; harder: 'less' | 'more'; step?: number | null }

export function isSetting(value: unknown): value is Setting {
  if (typeof value !== 'object' || value === null) return false
  const { name, unit, harder, step } = value as Record<string, unknown>
  return (
    typeof name === 'string' &&
    name.trim().length >= 1 &&
    name.trim().length <= 40 &&
    typeof unit === 'string' &&
    unit.trim().length <= 12 &&
    (harder === 'less' || harder === 'more') &&
    (step === undefined || step === null || (typeof step === 'number' && step > 0 && step <= 10_000))
  )
}

/** A setting's value on a day: a number up to ±100,000 (cm, a level, a band's kg). */
export const isSettingValue = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100_000

/** A set with the setting it was done at (null: none noted, counts as the easiest). */
export type Leveled = { setting?: number | null }

/** How hard a setting value is, higher = harder: none noted is the easiest. */
function hardness(value: number | null | undefined, harder: Setting['harder']) {
  if (value === null || value === undefined) return -Infinity
  return harder === 'less' ? -value : value
}

/**
 * The next harder value after `value`: one step less or more; null without a step, or when it would step below 0 (there
 * is no box 5 cm under the floor; a setting already below 0 goes on).
 */
export function nextHarder(value: number, setting: Setting) {
  if (!setting.step) return null
  const next = Math.round((setting.harder === 'less' ? value - setting.step : value + setting.step) * 100) / 100
  return value >= 0 && next < 0 ? null : next
}

/** A setting value in short: "55 cm" with a unit, else "Level 3" (its name and the value). */
export function settingValueText(value: number, setting: Setting) {
  const number = formatNumber(value, { digits: 2 })
  return setting.unit ? `${number} ${setting.unit}` : `${setting.name} ${number}`
}

/** Whether value a is a harder setting than b. */
export const isHarder = (a: number | null | undefined, b: number | null | undefined, harder: Setting['harder']) => hardness(a, harder) > hardness(b, harder)

/** The bands records rank sets with (shared/training/bands.ts): their ends, by id. */
export type BandEnds = Pick<Band, 'id' | 'minKg' | 'maxKg'>

/**
 * How the sets of an exercise rank: which way its setting is harder (null: it has none), the order of its bands and kg,
 * and the person's bands. The bands are as they are now, archived ones too: a range corrected ranks the old sets anew.
 */
export type Ranking = { harder: Setting['harder'] | null; order: BandOrder; bands: readonly BandEnds[] }

/** By kg, then reps: of an exercise without a setting whose sets have no bands. */
const byKgAndReps: Ranking = { harder: null, order: 'strongest first', bands: [] }

/** How the sets of this exercise rank. */
export const rankingOf = (exercise: { track: string; assisted?: boolean; setting?: Setting | null } | undefined, bands: readonly BandEnds[]): Ranking => ({
  harder: exercise?.setting?.harder ?? null,
  order: bandOrderOf(exercise),
  bands,
})

/** How much harder a (> 0) was than b by its bands and kg, in the order of the exercise's bands; 0 when equally hard. */
export function compareLoad(a: SetValues, b: SetValues, { bands, order }: Ranking) {
  if (order === 'least help first') return -compareHelp(a, b, bands)
  const [bandsA, bandsB] = [combinationStrength(a.bands, bands), combinationStrength(b.bands, bands)]
  const byBands = bandsA.strength - bandsB.strength || bandsA.maxKg - bandsB.maxKg
  const byKg = (a.weightKg ?? 0) - (b.weightKg ?? 0)
  return order === 'kg first' ? byKg || byBands : byBands || byKg
}

/**
 * Whether set a is a better record than set b: for exercises with a setting the harder setting wins, then the stronger
 * bands (combinationStrength, then the higher upper ends),
 * then heavier, then more reps within the time (held exercises that count them), then more reps (or seconds), then more
 * reps of the easier variation. No kg noted counts as bodyweight (0 kg), so bodyweight exercises go by reps alone; no
 * bands (or a band not known) count as 0 too, so exercises with kg go as before. With the order
 * 'least help first' (assisted exercises, bandOrderOf) less help wins in place of bands and kg (helpOf: weaker
 * bands, less of a negative kg), and none beats every combination; with 'kg first' heavier wins before the bands do.
 */
export function beats(a: SetValues & Leveled, b: SetValues & Leveled, ranking = byKgAndReps) {
  const { harder } = ranking
  if (harder) {
    const settingA = hardness(a.setting, harder)
    const settingB = hardness(b.setting, harder)
    if (settingA !== settingB) return settingA > settingB
  }
  const byLoad = compareLoad(a, b, ranking)
  if (byLoad) return byLoad > 0
  if ((a.timedReps ?? 0) !== (b.timedReps ?? 0)) return (a.timedReps ?? 0) > (b.timedReps ?? 0)
  if ((a.reps ?? 0) !== (b.reps ?? 0)) return (a.reps ?? 0) > (b.reps ?? 0)
  return (a.easierReps ?? 0) > (b.easierReps ?? 0)
}

/** The best of the given sets with something noted (the first of equals); null when none has. */
export function bestOf<T extends SetValues & Leveled>(sets: T[], ranking = byKgAndReps): T | null {
  let best: T | null = null
  for (const set of sets) if (noted(set) && (best === null || beats(set, best, ranking))) best = set
  return best
}

/**
 * The set of a day that is a new personal record: the day's best, when it beats the best before that day. Null on the
 * first day with anything noted (there is nothing to beat yet). Sets carry the day's setting for exercises with one.
 */
export function newRecord<T extends SetDetail & Leveled>(details: T[], bestBefore: (SetValues & Leveled) | null, ranking = byKgAndReps): T | null {
  const dayBest = bestOf(details, ranking)
  return dayBest && bestBefore && beats(dayBest, bestBefore, ranking) ? dayBest : null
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

/** An exercise's name: up to 80 characters once trimmed (a band's and a setting's: 40). */
export const maxExerciseName = 80

/** Why a value is no name for an exercise: nothing in it once trimmed (or no text), or too long; undefined: it is one. */
export function exerciseNameProblem(value: unknown): 'blank' | 'long' | undefined {
  const { length } = typeof value === 'string' ? value.trim() : ''
  return length === 0 ? 'blank' : length > maxExerciseName ? 'long' : undefined
}
