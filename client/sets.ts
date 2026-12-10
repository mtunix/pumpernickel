// How the Training screen shows and reads sets. What a set means (done, which details are kept, what a set may
// hold) is in server/training/rules.ts, shared with the server.
import { isKg, isReps, setRange } from '../server/training/rules.ts'
import type { DayEntry, Exercise, SetDetail, Setting } from './types.ts'

/** Sets per muscle group and week that count as enough: the 8–12 "goldilocks" zone. */
export const weeklyZone = { min: 8, max: 12 }

/** "0 / 1 set", "2 / 5–6 sets", "1 set" (no plan) */
export function setsLabel(setsDone: number, sets: string) {
  if (!sets) return `${setsDone} ${setsDone === 1 ? 'set' : 'sets'}`
  return `${setsDone} / ${sets} ${setRange(sets).max === 1 ? 'set' : 'sets'}`
}

const kgText = (kg: number) => String(Math.round(kg * 100) / 100)

/** A setting's value in short: "55 cm" with a unit, else "Level 3" (its name and the value); "" for none. */
export function settingText(value: number | null | undefined, setting: Setting | null | undefined) {
  if (value === null || value === undefined || !setting) return ''
  return setting.unit ? `${kgText(value)} ${setting.unit}` : `${setting.name} ${kgText(value)}`
}

/** A setting's value as typed, with a decimal point or comma: null when empty, undefined when it is no number. */
export function parseSetting(text: string) {
  const trimmed = text.trim().replace(',', '.')
  if (!trimmed) return null
  return /^-?\d{1,5}(\.\d{1,2})?$/.test(trimmed) ? Number(trimmed) : undefined
}

/** What a set detail field shows: "" for nothing noted. */
export const fieldText = (value: number | null) => (value === null ? '' : kgText(value))

/** Reps or seconds as typed: null when empty, undefined when it is no whole number a set can hold. */
export function parseAmount(text: string) {
  const trimmed = text.trim()
  if (!trimmed) return null
  return /^\d{1,4}$/.test(trimmed) && isReps(Number(trimmed)) ? Number(trimmed) : undefined
}

/**
 * kg as typed, with a decimal point or comma: null when empty, undefined when it is no number (yet, as in "22,") or
 * more than a set can hold (the server would refuse it).
 */
export function parseKg(text: string) {
  const trimmed = text.trim().replace(',', '.')
  if (!trimmed) return null
  return /^-?\d{1,4}(\.\d{1,2})?$/.test(trimmed) && isKg(Number(trimmed)) ? Number(trimmed) : undefined
}

/** Reps and the easier variation's reps of a set: "4 + 4"; just "4" without easier reps, "–" for not noted. */
const repsText = (detail: Pick<SetDetail, 'reps' | 'easierReps'>) =>
  detail.easierReps === null ? String(detail.reps ?? '–') : `${detail.reps ?? '–'} + ${detail.easierReps}`

/** A held set with the reps done in its time: "12 in 45 s"; "45 s" without reps, "12 reps" without seconds. */
function timedText(detail: Pick<SetDetail, 'reps' | 'easierReps' | 'timedReps'>) {
  const time = detail.reps === null && detail.easierReps === null ? null : `${repsText(detail)} s`
  if (detail.timedReps == null) return time ?? '–' // missing in days cached before reps in the time
  return time ? `${detail.timedReps} in ${time}` : `${detail.timedReps} reps`
}

/**
 * The noted sets in short: "12, 12, 10 × 25 kg", "8 × 20, 6 × 22.5 kg", "12, 10 reps", "30, 25 s", "4 + 4, 4 + 3 reps"
 * (then the easier variation), "12 in 45 s, 10 in 40 s" (reps within held sets). Sets with nothing noted are left
 * out; "–" stands for reps not noted.
 */
export function detailsLabel(details: SetDetail[], measure: Exercise['measure']) {
  const noted = details.filter(
    (detail) => detail.reps !== null || detail.weightKg !== null || detail.easierReps !== null || detail.timedReps != null,
  )
  if (!noted.length) return ''
  const seconds = measure === 'seconds'
  const timed = noted.some((detail) => detail.timedReps != null)
  const amount = (detail: SetDetail) =>
    timed ? timedText(detail) : detail.reps === null && detail.easierReps === null ? '–' : seconds ? `${repsText(detail)} s` : repsText(detail)
  const weights = new Set(noted.map((detail) => detail.weightKg))
  if (weights.size === 1) {
    const [kg] = weights
    if (kg === null && timed) return noted.map(amount).join(', ')
    if (kg === null) return `${noted.map(repsText).join(', ')} ${seconds ? 's' : 'reps'}`
    return `${noted.map(amount).join(', ')} × ${kgText(kg)} kg`
  }
  return `${noted.map((detail) => (detail.weightKg === null ? amount(detail) : `${amount(detail)} × ${kgText(detail.weightKg)}`)).join(', ')} kg`
}

/**
 * What the next set probably is: like the set before it today, else like the same set last time (or its last set),
 * else the planned reps when they are a single number.
 */
export function suggestedSet(entry: Pick<DayEntry, 'setsDone' | 'details' | 'previous' | 'reps'>) {
  const values = ({ reps, weightKg, easierReps, timedReps }: SetDetail) => ({ reps, weightKg, easierReps, timedReps })
  const before = entry.details.find((detail) => detail.setNumber === entry.setsDone)
  if (before) return values(before)
  const last = entry.previous?.details ?? []
  const same = last.find((detail) => detail.setNumber === entry.setsDone + 1) ?? last.at(-1)
  if (same) return values(same)
  const planned = entry.reps.match(/^\s*(\d+)\s*$/)?.[1]
  return { reps: planned ? Number(planned) : null, weightKg: null, easierReps: null, timedReps: null }
}

// milestones have no easier reps or reps in the time
type SetShown = { reps: number | null; weightKg: number | null; easierReps?: number | null; timedReps?: number | null }

/**
 * One set in short: "1 × 45 kg", "10 s × 15 kg", "45 kg" (reps not noted), "15 reps", "30 s", "4 + 4 reps",
 * "12 reps in 45 s".
 */
export function setLabel(set: SetShown, measure: Exercise['measure']) {
  const easierReps = set.easierReps ?? null
  const timedReps = set.timedReps ?? null
  if (timedReps !== null) {
    const time = set.reps === null && easierReps === null ? '' : ` in ${repsText({ reps: set.reps, easierReps })} s`
    const amount = `${timedReps} ${timedReps === 1 ? 'rep' : 'reps'}${time}`
    return set.weightKg === null ? amount : `${amount} × ${kgText(set.weightKg)} kg`
  }
  const noReps = set.reps === null && easierReps === null
  const reps = repsText({ reps: set.reps, easierReps })
  const amount = noReps ? '' : measure === 'seconds' ? `${reps} s` : reps
  if (set.weightKg === null) return measure === 'seconds' || noReps ? amount : `${amount} reps`
  return amount ? `${amount} × ${kgText(set.weightKg)} kg` : `${kgText(set.weightKg)} kg`
}

/**
 * What a record gained on the one before: "60 → 55 cm" (a harder setting), "+9 kg", "+2 reps" (more reps within a held
 * set), "+3 reps", "+5 s" (more reps at the same kg), "+1 easier rep" (same reps, more of the easier variation).
 */
export function recordGain(
  record: SetShown & { setting?: number | null },
  before: SetShown & { setting?: number | null },
  measure: Exercise['measure'],
  setting: Setting | null = null,
) {
  const [now, then] = [record.setting ?? null, before.setting ?? null]
  if (setting && now !== null && now !== then)
    return then === null ? settingText(now, setting) : `${kgText(then)} → ${settingText(now, setting)}`
  const kg = (record.weightKg ?? 0) - (before.weightKg ?? 0)
  if (kg) return `${kg > 0 ? '+' : '−'}${kgText(Math.abs(kg))} kg`
  const timed = (record.timedReps ?? 0) - (before.timedReps ?? 0)
  if (timed) return `+${timed} ${timed === 1 ? 'rep' : 'reps'}`
  const unit = (n: number) => (measure === 'seconds' ? 's' : n === 1 ? 'rep' : 'reps')
  const reps = (record.reps ?? 0) - (before.reps ?? 0)
  if (reps) return `+${reps} ${unit(reps)}`
  const easier = (record.easierReps ?? 0) - (before.easierReps ?? 0)
  return `+${easier} easier ${unit(easier)}`
}
