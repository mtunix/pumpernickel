// What the supplement routes answer (server/supplements.ts, server/creatine.ts).

import { formatWeight, getUnits, type UnitSystem } from './units.ts'
export type Supplement = {
  id: number
  name: string
  dose: number // the usual amount, in unit
  unit: string
  waterKg: number | null // creatine: kg of water held with full stores; null = holds none
  step?: number | null // amount one tap adds; null = the whole dose (missing in answers saved before it existed)
  remindAt?: string | null // "HH:MM": a push when the dose isn't complete by then
  archived: boolean
  position: number
}

export type SupplementListItem = Supplement & { days28: number; full28?: number; lastTaken: string | null; logged: number }

/** A day's amount against the dose: complete from the dose on, partial below it. */
export function statusOf(amount: number | null | undefined, dose: number): 'complete' | 'partial' | 'none' {
  if (amount == null || amount <= 0) return 'none'
  return amount >= dose - 1e-9 ? 'complete' : 'partial'
}

/** One tap on Today: the amount plus a step (the dose when it has none), never past the dose. */
export function tapped(amount: number | null, s: Pick<Supplement, 'dose' | 'step'>) {
  const step = s.step ?? s.dose
  return Math.min(s.dose, Math.round(((amount ?? 0) + step) * 1000) / 1000)
}

/** The minus on Today: a step back; null when nothing is left. */
export function untapped(amount: number, s: Pick<Supplement, 'dose' | 'step'>) {
  const left = Math.round((amount - (s.step ?? s.dose)) * 1000) / 1000
  return left > 0 ? left : null
}

export type CreatineState = {
  supplementId: number
  name: string
  saturationPct: number
  waterKg: number
  maxWaterKg: number
  taking: boolean
  dose: number
  daysTo: { full: number | null } | { baseline: number | null }
}

export type SupplementDay = {
  date: string
  items: (Supplement & { amount: number | null })[] // amount taken on date; null = not taken
  creatine: CreatineState[]
}

export type SupplementIntake = {
  supplement: Supplement
  from: string
  to: string
  days: { date: string; amount: number }[]
  water: { date: string; saturationPct: number; waterKg: number }[] | null
}

export const supplementUnits = ['g', 'mg', 'µg', 'IU', 'ml', 'capsule', 'tablet', 'drop', 'scoop']

export const numberText = (amount: number) => amount.toLocaleString('en-GB', { maximumFractionDigits: 2 })

/** "5 g", "2 capsules", "1,000 IU". */
export function amountText(amount: number, unit: string) {
  const number = numberText(amount)
  const counted = ['capsule', 'tablet', 'drop', 'scoop'].includes(unit)
  return `${number} ${counted && amount !== 1 ? `${unit}s` : unit}`
}

/** A typed amount with a decimal comma or point; NaN when it is no number. */
export const parseNumber = (text: string) => (text.trim() ? Number(text.trim().replace(',', '.')) : NaN)

/** "Stores ≈ 78 % full · ≈ 0.8 kg water · full in ~6 days at 5 g a day", or how they run down after stopping. */
export function creatineText(state: CreatineState, units: UnitSystem = getUnits()) {
  const water = `≈ ${formatWeight(state.waterKg, units, { fixed: true })} water`
  if ('full' in state.daysTo) {
    if (state.daysTo.full === 0) return `Stores full · ${water} (of up to ${formatWeight(state.maxWaterKg, units, { digits: 2 })})`
    const when = state.daysTo.full === null ? 'not full at this dose' : `full in ~${days(state.daysTo.full)} at ${amountText(state.dose, 'g')} a day`
    return `Stores ≈ ${state.saturationPct} % full · ${water} · ${when}`
  }
  if (state.daysTo.baseline === 0) return 'Stores back to baseline · no water held'
  const back = state.daysTo.baseline === null ? '' : ` · back to baseline in ~${days(state.daysTo.baseline)}`
  return `Not taken lately: stores ≈ ${state.saturationPct} % · ${water}${back}`
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** Names that are creatine, in English and German: a new one holds water by default. */
export const isCreatineName = (name: string) => /creatin|kreatin/i.test(name)
