// What the supplement routes answer (server/supplements/supplements.ts, server/supplements/creatine.ts).

import { weekdayName } from '../common/dates.ts'
import { getT } from '../i18n/index.ts'
import { formatNumber, formatWeight, getUnits, parseNumber, type UnitSystem } from '../common/units.ts'

export type Supplement = {
  id: number
  name: string
  dose: number // the usual amount, in unit
  unit: string
  waterKg: number | null // creatine: kg of water held with full stores; null = holds none
  step?: number | null // amount one tap adds; null = the whole dose (missing in answers saved before it existed)
  slot?: string // the time of day: waking, breakfast, lunch, dinner, bed, any (missing in answers saved before it existed)
  schedule?: Schedule // how often (missing in answers saved before it existed: every day)
  weekdays?: number[] | null // schedule weekdays: Monday 1 … Sunday 7
  archived: boolean
  position: number
}

/** How often: every day, as needed (never expected), on training days, on chosen weekdays. */
export type Schedule = 'daily' | 'optional' | 'training' | 'weekdays'
export const schedules: Schedule[] = ['daily', 'optional', 'training', 'weekdays']

/** days28 and full28 among the due28 days due in the last 28 (null: as needed, among all). */
export type SupplementListItem = Supplement & {
  days28: number
  full28?: number
  due28?: number | null
  lastTaken: string | null
  logged: number
}

/** How often, after the dose: "" every day, "as needed", "training days", "Mon, Wed, Fri". */
export function scheduleText(s: Pick<Supplement, 'schedule' | 'weekdays'>) {
  const t = getT().supplements.scheduleShort
  if (s.schedule === 'optional') return t.optional
  if (s.schedule === 'training') return t.training
  if (s.schedule === 'weekdays') return (s.weekdays ?? []).map((day) => weekdayName(day, 'short')).join(', ')
  return ''
}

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

/**
 * A time of day a supplement is taken, with its name (the meals' as named in the diary), its reminder time ("HH:MM",
 * null: none) and, in a day's answer, when its meal was first logged that day (ISO; null: not yet, or no meal).
 */
export type Slot = { key: string; name: string; remindBy?: string | null; loggedAt?: string | null }

export type SupplementDay = {
  date: string
  // In the order of the day's times; amount taken on date, null = not taken; due: expected that day (missing: yes).
  items: (Supplement & { amount: number | null; due?: boolean })[]
  slots?: Slot[] // the times of day in their order (missing in answers saved before they existed)
  creatine: CreatineState[]
}

export type SupplementIntake = {
  supplement: Supplement
  from: string
  to: string
  days: { date: string; amount: number }[]
  notDue?: string[] // the dates it wasn't due on
  water: { date: string; saturationPct: number; waterKg: number }[] | null
}

/** The units a dose can have, as stored (English keys; unitText shows them in the language). */
export const supplementUnits = ['g', 'mg', 'µg', 'IU', 'ml', 'capsule', 'tablet', 'drop', 'scoop']

/** A stored unit as shown: "capsules" with an amount other than 1 ("Kapseln"), "capsule" without one. */
export const unitText = (unit: string, amount = 1) => getT().supplements.unit(unit, amount)

export const numberText = (amount: number) => formatNumber(amount, { digits: 2, grouping: true })

/** "5 g", "2 capsules", "1,000 IU" ("2 Kapseln", "1.000 IE"). */
export const amountText = (amount: number, unit: string) => `${numberText(amount)} ${unitText(unit, amount)}`

/** A typed amount with a decimal comma or point; NaN when it is no number (common/units.ts). */
export { parseNumber }

/** "Stores ≈ 78 % full · ≈ 0.8 kg water · full in ~6 days at 5 g a day", or how they run down after stopping. */
export function creatineText(state: CreatineState, units: UnitSystem = getUnits()) {
  const t = getT().supplements.creatine
  const water = t.water(formatWeight(state.waterKg, units, { fixed: true }))
  const pct = formatNumber(state.saturationPct, { digits: 0 })
  if ('full' in state.daysTo) {
    if (state.daysTo.full === 0) return t.full(water, formatWeight(state.maxWaterKg, units, { digits: 2 }))
    const when = state.daysTo.full === null ? t.notFullAtDose : t.fullIn(t.inDays(state.daysTo.full), amountText(state.dose, 'g'))
    return t.filling(pct, water, when)
  }
  if (state.daysTo.baseline === 0) return t.atBaseline
  const back = state.daysTo.baseline === null ? '' : ` · ${t.backIn(t.inDays(state.daysTo.baseline))}`
  return `${t.notTaken(pct, water)}${back}`
}

/** Names that are creatine, in English and German: a new one holds water by default. */
export const isCreatineName = (name: string) => /creatin|kreatin/i.test(name)
