// What the supplement routes answer (server/supplements.ts, server/creatine.ts).

export type Supplement = {
  id: number
  name: string
  dose: number // the usual amount, in unit
  unit: string
  waterKg: number | null // creatine: kg of water held with full stores; null = holds none
  archived: boolean
  position: number
}

export type SupplementListItem = Supplement & { days28: number; lastTaken: string | null; logged: number }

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

/** "5 g", "2 capsules", "1,000 IU". */
export function amountText(amount: number, unit: string) {
  const number = amount.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  const counted = ['capsule', 'tablet', 'drop', 'scoop'].includes(unit)
  return `${number} ${counted && amount !== 1 ? `${unit}s` : unit}`
}

/** A typed amount with a decimal comma or point; NaN when it is no number. */
export const parseNumber = (text: string) => (text.trim() ? Number(text.trim().replace(',', '.')) : NaN)

/** "Stores ≈ 78 % full · ≈ 0.8 kg water · full in ~6 days at 5 g a day", or how they run down after stopping. */
export function creatineText(state: CreatineState) {
  const water = `≈ ${state.waterKg.toFixed(1)} kg water`
  if ('full' in state.daysTo) {
    if (state.daysTo.full === 0) return `Stores full · ${water} (of up to ${state.maxWaterKg} kg)`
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
