// What to aim for next time (double progression): the planned rep range ("4–8") against the sets of last time. Every
// set at the top of the range → more weight (or a harder variation or setting); a set below its bottom → stay; else
// more reps. A harder setting than last time starts the range again.
// Also: a set's load as % of body weight, for exercises whose kg are added to body weight (pull-ups, hangs).
import { isHarder, nextHarder } from '../server/training/rules.ts'
import { settingText } from './sets.ts'
import type { DayEntry, Exercise, SetDetail } from './types.ts'
import { formatWeight, getUnits, heavierKg, loadStep, type UnitSystem } from './units.ts'

/** The planned reps (or seconds) as a range: "4–8", "8-12 per leg", "10 s, 3 min rest" (10–10). Null for "hold", "~10 min". */
export function repRange(reps: string) {
  const match = reps.match(/^\s*(\d+)(?:\s*[–-]\s*(\d+))?/)
  if (!match) return null
  const min = Number(match[1])
  const max = match[2] ? Number(match[2]) : min
  return max >= min && min > 0 ? { min, max } : null
}

/** How much more weight in kg: 2.5 kg, 1 kg on light loads (dumbbell curls, wrists, under 10 kg). In lb: loadStep. */
export const kgStep = (kg: number) => loadStep(kg, 'metric')

/** An effort of 9 or 10 last time: repeat the weight once more before adding. */
export const hardEffort = 9

export type Hint =
  | { kind: 'heavier'; text: string; kg: number } // kg: the suggested weight for the next sets
  | { kind: 'setting'; text: string; value: number } // value: the suggested setting from today on (one step harder)
  | { kind: 'harder' | 'more' | 'stay' | 'repeat'; text: string }

const loadText = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2 })

/**
 * The hint for an exercise that notes reps (or seconds), from last time's sets and the planned range; null without
 * either. Weighted exercises go up in kg; ones with a setting ask for a harder setting; others for a harder variation
 * (or more weight).
 */
export function progressionHint(
  entry: Pick<DayEntry, 'reps' | 'previous' | 'setting'>,
  measure: Exercise['measure'],
  track: Exercise['track'],
  setting: Exercise['setting'] = null,
  units: UnitSystem = getUnits(),
): Hint | null {
  const range = repRange(entry.reps)
  const last = (entry.previous?.details ?? []).filter((detail): detail is SetDetail & { reps: number } => detail.reps !== null)
  if (!range || track === 'sets' || !last.length) return null
  const unit = measure === 'seconds' ? 's' : 'reps'
  const planned = range.min === range.max ? `${range.min} ${unit}` : `${range.min}–${range.max} ${unit}`
  const lowest = Math.min(...last.map((detail) => detail.reps))
  const weights = last.map((detail) => detail.weightKg).filter((kg) => kg !== null)
  const kg = weights.length ? Math.max(...weights) : null
  const rpe = entry.previous?.rpe ?? null
  const settingThen = entry.previous?.setting ?? null
  const settingNow = entry.setting?.value ?? null

  if (setting && settingThen !== null && isHarder(settingNow, settingThen, setting.harder)) {
    const change = `${settingText(settingThen, setting)} → ${settingText(settingNow, setting)}`
    return { kind: 'stay', text: `Harder setting than last time (${change}): fewer reps are fine, aim for ${planned}.` }
  }
  if (lowest < range.min) {
    const at = kg === null ? '' : ` at ${loadText(kg, units)}`
    return { kind: 'stay', text: `Below ${planned} last time (${lowest} ${unit}): stay${at} until every set gets ${range.min}.` }
  }
  if (lowest >= range.max) {
    if (rpe !== null && rpe >= hardEffort)
      return { kind: 'repeat', text: `Top of ${planned} reached, but it felt RPE ${rpe}: repeat it once more before going up.` }
    if (track === 'weighted' && kg !== null) {
      const next = heavierKg(kg, units) // one step up from what is shown: 40 → 42.5 kg, 185 → 190 lb
      return { kind: 'heavier', kg: next, text: `Every set reached ${planned} last time: go up to ${loadText(next, units)}.` }
    }
    const far = lowest >= range.max + 4 ? ` (${lowest}+ ${unit}, well above the plan: or update the plan)` : ''
    if (setting) {
      const base = settingThen ?? settingNow
      const next = base === null ? null : nextHarder(base, setting)
      const reached = `Every set reached ${planned} last time: make it harder`
      if (next !== null) return { kind: 'setting', value: next, text: `${reached}, try ${settingText(next, setting)}${far}.` }
      const name = setting.name.toLowerCase()
      const way = setting.harder === 'less' ? 'below' : 'above'
      const text = base === null ? `${reached} (${name}: ${setting.harder} is harder)${far}.` : `${reached}: ${name} ${way} ${settingText(base, setting)}${far}.`
      return { kind: 'harder', text }
    }
    return { kind: 'harder', text: `Every set reached ${planned} last time: add weight or a harder variation${far}.` }
  }
  return { kind: 'more', text: `In ${planned}: aim for one more ${measure === 'seconds' ? 'second' : 'rep'} per set than last time.` }
}

/** Total load as % of body weight: (body + kg) / body. Null without kg or a body weight. */
export function percentOfBody(weightKg: number | null, bodyKg: number | null | undefined) {
  if (weightKg === null || !bodyKg) return null
  return Math.round(((bodyKg + weightKg) / bodyKg) * 100)
}
