// How the Training screen shows and reads sets. What a set means (done, which details are kept, what a set may
// hold) is in server/training/rules.ts, shared with the server.
import { isKg, isReps, setRange } from '../server/training/rules.ts'
import type { DayEntry, Exercise, SetDetail } from './types.ts'

/** Sets per muscle group and week that count as enough: the 8–12 "goldilocks" zone. */
export const weeklyZone = { min: 8, max: 12 }

/** "0 / 1 set", "2 / 5–6 sets", "1 set" (no plan) */
export function setsLabel(setsDone: number, sets: string) {
  if (!sets) return `${setsDone} ${setsDone === 1 ? 'set' : 'sets'}`
  return `${setsDone} / ${sets} ${setRange(sets).max === 1 ? 'set' : 'sets'}`
}

const kgText = (kg: number) => String(Math.round(kg * 100) / 100)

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

/**
 * The noted sets in short: "12, 12, 10 × 25 kg", "8 × 20, 6 × 22.5 kg", "12, 10 reps", "30, 25 s".
 * Sets with nothing noted are left out; "–" stands for reps not noted next to a weight.
 */
export function detailsLabel(details: SetDetail[], measure: Exercise['measure']) {
  const noted = details.filter((detail) => detail.reps !== null || detail.weightKg !== null)
  if (!noted.length) return ''
  const seconds = measure === 'seconds'
  const amount = (detail: SetDetail) => (detail.reps === null ? '–' : seconds ? `${detail.reps} s` : String(detail.reps))
  const weights = new Set(noted.map((detail) => detail.weightKg))
  if (weights.size === 1) {
    const [kg] = weights
    if (kg === null) return `${noted.map((detail) => detail.reps).join(', ')} ${seconds ? 's' : 'reps'}`
    return `${noted.map(amount).join(', ')} × ${kgText(kg)} kg`
  }
  return `${noted.map((detail) => (detail.weightKg === null ? amount(detail) : `${amount(detail)} × ${kgText(detail.weightKg)}`)).join(', ')} kg`
}

/**
 * What the next set probably is: like the set before it today, else like the same set last time (or its last set),
 * else the planned reps when they are a single number.
 */
export function suggestedSet(entry: Pick<DayEntry, 'setsDone' | 'details' | 'previous' | 'reps'>) {
  const before = entry.details.find((detail) => detail.setNumber === entry.setsDone)
  if (before) return { reps: before.reps, weightKg: before.weightKg }
  const last = entry.previous?.details ?? []
  const same = last.find((detail) => detail.setNumber === entry.setsDone + 1) ?? last.at(-1)
  if (same) return { reps: same.reps, weightKg: same.weightKg }
  const planned = entry.reps.match(/^\s*(\d+)\s*$/)?.[1]
  return { reps: planned ? Number(planned) : null, weightKg: null }
}

/** One set in short: "1 × 45 kg", "10 s × 15 kg", "45 kg" (reps not noted), "15 reps", "30 s". */
export function setLabel(set: { reps: number | null; weightKg: number | null }, measure: Exercise['measure']) {
  const amount = set.reps === null ? '' : measure === 'seconds' ? `${set.reps} s` : String(set.reps)
  if (set.weightKg === null) return measure === 'seconds' || set.reps === null ? amount : `${amount} reps`
  return amount ? `${amount} × ${kgText(set.weightKg)} kg` : `${kgText(set.weightKg)} kg`
}

/** What a record gained on the one before: "+9 kg", "+3 reps", "+5 s" (more reps at the same kg). */
export function recordGain(
  record: { reps: number | null; weightKg: number | null },
  before: { reps: number | null; weightKg: number | null },
  measure: Exercise['measure'],
) {
  const kg = (record.weightKg ?? 0) - (before.weightKg ?? 0)
  if (kg) return `${kg > 0 ? '+' : '−'}${kgText(Math.abs(kg))} kg`
  const reps = (record.reps ?? 0) - (before.reps ?? 0)
  return `+${reps} ${measure === 'seconds' ? 's' : reps === 1 ? 'rep' : 'reps'}`
}
