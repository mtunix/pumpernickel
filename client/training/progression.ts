// What to aim for next time (double progression): the planned rep range ("4–8") against the sets of last time. Every
// set at the top of the range → more weight, or the next bands up the ladder (or a harder variation or setting); a set
// below its bottom → stay; else more reps. A harder setting than last time starts the range again.
// With kg and bands the kg go up, and the bands stay theirs to change. Assisted exercises, whose bands help, go down the ladder instead, at last to no band.
// Also: a set's load as % of body weight, for exercises whose kg are added to body weight (pull-ups, hangs).
import { combinationRange, compareHelp, compareStrength, helpOf, nextCombination, nextLessHelp, type Band } from '../../shared/training/bands.ts'
import { isHarder, nextHarder } from '../../shared/training/rules.ts'
import { getT } from '../i18n/index.ts'
import { bandRangeText, combinationText } from './bands.ts'
import { loadOf, notesSets, settingText } from './sets.ts'
import type { DayEntry, Exercise, SetDetail } from './types.ts'
import { formatWeight, getUnits, heavierKg, loadStep, type UnitSystem } from '../common/units.ts'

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
  | { kind: 'bands'; text: string; bands: number[] } // bands: the suggested bands for the next sets (sorted ids; none: without a band)
  | { kind: 'harder' | 'more' | 'stay' | 'repeat'; text: string }

const loadText = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2 })

/**
 * The hint for an exercise that notes reps (or seconds), from last time's sets and the planned range; null without
 * either. Weighted exercises go up in kg; banded ones to the next combination of bands (bandLadder), and at the
 * strongest they have, like the others: ones with a setting ask for a harder setting; others for a harder variation
 * (or more weight). assisted: its bands help, so the next step is the next weaker combination, then no band, and only
 * then the harder variation or setting. harder: the variation to name there (harderName, exercises/library.ts), if any.
 */
export function progressionHint(
  entry: Pick<DayEntry, 'reps' | 'previous' | 'setting'>,
  measure: Exercise['measure'],
  track: Exercise['track'],
  setting: Exercise['setting'] = null,
  units: UnitSystem = getUnits(),
  bands: readonly Band[] = [],
  assisted = false,
  harder?: string,
): Hint | null {
  const range = repRange(entry.reps)
  const last = (entry.previous?.details ?? []).filter((detail): detail is SetDetail & { reps: number } => detail.reps !== null)
  if (!range || !notesSets(track) || !last.length) return null
  const t = getT().sets.hint
  const seconds = measure === 'seconds'
  const planned = t.planned(range.min, range.max, seconds)
  const lowest = Math.min(...last.map((detail) => detail.reps))
  const weights = last.map((detail) => detail.weightKg).filter((kg) => kg !== null)
  const kg = weights.length ? Math.max(...weights) : null
  // With kg and bands the kg go up, the bands stay as they were: other ones are never suggested.
  const kept = track === 'weighted_bands' && last.some((detail) => detail.bands?.length)
  const kgLoad = (load: number) => (kept ? t.sameBands(loadText(load, units)) : loadText(load, units))
  // The bands as the kg: the hardest set's; assisted, the set helped least.
  const banded = track === 'bands' && !assisted ? strongestBands(last, bands) : null
  const helped = track === 'bands' && assisted ? leastHelped(last, bands) : null
  const rpe = entry.previous?.rpe ?? null
  const settingThen = entry.previous?.setting ?? null
  const settingNow = entry.setting?.value ?? null

  if (setting && settingThen !== null && isHarder(settingNow, settingThen, setting.harder)) {
    const change = `${settingText(settingThen, setting)} → ${settingText(settingNow, setting)}`
    return { kind: 'stay', text: t.harderSetting(change, planned) }
  }
  if (lowest < range.min) {
    const at = helped ? loadOf(helped, units, bands, false) : banded ? combinationText(banded, bands) : kg === null ? null : kgLoad(kg)
    return { kind: 'stay', text: t.below(planned, t.amount(lowest, seconds), at, range.min) }
  }
  if (lowest >= range.max) {
    if (rpe !== null && rpe >= hardEffort) return { kind: 'repeat', text: t.repeat(planned, rpe) }
    if ((track === 'weighted' || track === 'weighted_bands') && kg !== null) {
      const next = heavierKg(kg, units) // one step up from what is shown: 40 → 42.5 kg, 185 → 190 lb
      return { kind: 'heavier', kg: next, text: t.heavier(planned, kgLoad(next)) }
    }
    const nextBands = helped ? nextLessHelp(helped, bands) : banded && nextCombination(banded, bands)
    if (nextBands) {
      const ends = combinationRange(nextBands, bands)
      const load = ends && `${combinationText(nextBands, bands)} (${bandRangeText(ends.minKg, ends.maxKg, units)})`
      return { kind: 'bands', bands: nextBands, text: load === null ? t.withoutBand(planned) : helped ? t.lessHelp(planned, load) : t.heavier(planned, load) }
    }
    const far = lowest >= range.max + 4 ? t.far(lowest, seconds) : ''
    if (setting) {
      const base = settingThen ?? settingNow
      const next = base === null ? null : nextHarder(base, setting)
      if (next !== null) return { kind: 'setting', value: next, text: t.trySetting(planned, settingText(next, setting), far) }
      const text =
        base === null
          ? t.settingWay(planned, setting.name, setting.harder, far)
          : t.settingBeyond(planned, setting.name, setting.harder, settingText(base, setting), far)
      return { kind: 'harder', text }
    }
    return {
      kind: 'harder',
      text: helped ? t.unassisted(planned, far, harder) : banded ? t.strongestBands(planned, far, harder) : t.harderVariation(planned, far, harder),
    }
  }
  return { kind: 'more', text: t.more(planned, seconds) }
}

/** The bands of the strongest of these sets (combinationStrength); null when none has bands, or none known. */
function strongestBands(sets: readonly SetDetail[], bands: readonly Band[]) {
  const known = sets.map((set) => set.bands ?? []).filter((ids) => combinationRange(ids, bands) !== null)
  return known.length ? known.reduce((a, b) => (compareStrength(b, a, bands) > 0 ? b : a)) : null
}

/** The set of these that was helped least (helpOf); null when no set's help is known. */
function leastHelped(sets: readonly SetDetail[], bands: readonly Band[]) {
  const known = sets.filter((set) => helpOf(set, bands) !== null)
  return known.length ? known.reduce((a, b) => (compareHelp(b, a, bands) < 0 ? b : a)) : null
}

/** Total load as % of body weight: (body + kg) / body. Null without kg or a body weight. */
export function percentOfBody(weightKg: number | null, bodyKg: number | null | undefined) {
  if (weightKg === null || !bodyKg) return null
  return Math.round(((bodyKg + weightKg) / bodyKg) * 100)
}
