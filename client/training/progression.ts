// What to aim for next time (double progression): the planned rep range ("4–8") against the sets of last time. Every
// set at the top of the range → more weight, or the next bands up the ladder (or a harder variation or setting); a set
// below its bottom → stay; else more reps. A harder setting than last time starts the range again.
// Without progress in the last sessions (a stall, shared/training/stall.ts): a lighter week when they were hard, then
// back to the kg before it; else to stay when that is the aim (losing weight), a variation, or the next step up when
// every set reached the top.
// A step of a skill one follows (shared/training/skills/standing.ts) goes to the next step instead of a harder variation,
// once its target is reached twice in a row, or one back when it is far too hard. With neither due it stays at its target.
// Once the goal is reached, its easier steps are exercises as any other.
// With kg and bands the kg go up, and the bands stay theirs to change. Assisted exercises, whose bands help, go down the ladder instead, at last to no band;
// a step that is done with bands goes down it before the next step, which takes the place of no band.
// Also: a set's load as % of body weight, for exercises whose kg are added to body weight (pull-ups, hangs).
import { bandOrderOf, combinationRange, compareHelp, compareStrength, helpOf, nextCombination, nextLessHelp, type Band } from '../../shared/training/bands.ts'
import { hintRange, isHarder, nextHarder, setRange } from '../../shared/training/rules.ts'
import { isDoneWithBands, isHelped, isSoonAfter, reaches } from '../../shared/training/skills/sessions.ts'
import { skillOf, stepOf } from '../../shared/training/skills/graph.ts'
import { hardEffort } from '../../shared/training/stall.ts'
import { getT } from '../i18n/index.ts'
import { bandRangeText, combinationText } from './bands.ts'
import { amountText, exerciseName, skillName, targetText } from './skills/skill-text.ts'
import { loadOf, settingText } from './sets.ts'
import type { DayEntry, Exercise, SetDetail } from './types.ts'
import { formatWeight, getUnits, heavierKg, lighterKg, loadStep, type UnitSystem } from '../common/units.ts'

/** How much more weight in kg: 2.5 kg, 1 kg on light loads (dumbbell curls, wrists, under 10 kg). In lb: loadStep. */
export const kgStep = (kg: number) => loadStep(kg, 'metric')

export type Hint =
  | { kind: 'heavier' | 'back'; text: string; kg: number } // kg: the suggested weight for the next sets
  | { kind: 'lighter'; text: string; kg?: number | null } // null: without any added; missing: no number to suggest
  | { kind: 'setting'; text: string; value: number } // value: the suggested setting from today on (one step harder)
  | { kind: 'bands'; text: string; bands: number[] } // bands: the suggested bands for the next sets (sorted ids; none: without a band)
  | { kind: 'nextStep' | 'stepBack'; text: string; skill: string; to: string[] } // to: the steps of the skill to go to (library ids)
  | { kind: 'harder' | 'more' | 'stay' | 'repeat' | 'variation'; text: string }

/** The kg a hint suggests for the next set; null: none added; undefined: it says nothing of kg. */
export const hintedKg = (hint: Hint | null) => (hint && 'kg' in hint ? hint.kg : undefined)

const loadText = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2 })

/** What a hint goes by, beside the day's entry. */
export type HintBasis = {
  /** The exercise as it is set up; one that isn't loaded tracks nothing, so it has no hint but a skill's. */
  exercise: (Pick<Exercise, 'measure' | 'track'> & Partial<Pick<Exercise, 'setting' | 'assisted' | 'bodyweight' | 'libraryId'>>) | undefined
  date?: string // of the day the hint is for; without it, or a library exercise, a step of a skill is told no more than ready or back
  bands?: readonly Band[] // all of them, archived ones too
  bodyKg?: number | null // body weight that day, for an exercise whose kg are added to it; null: not known
  harder?: string // the variation to name as the harder one (harderName, exercises/library.ts), if any
  units?: UnitSystem
}

/**
 * The hint for an exercise that notes reps (or seconds), from last time's sets and the planned range; null without
 * either. Weighted exercises go up in kg; banded ones to the next combination of bands (bandLadder), and at the
 * strongest they have, like the others: ones with a setting ask for a harder setting; others for a harder variation
 * (or more weight). Where its bands help (assisted), the next step is the next weaker combination, then no band, and only
 * then the harder variation or setting.
 * In a stall (entry.stall) a lighter week after hard sessions with kg, else a variation (named too, unless a set was
 * below the range) in place of "stay" and "one more rep", or staying at last time's load when holding is the aim
 * (entry.stall.holding); in the lighter week (entry.lighterWeek) to stay at its kg,
 * then back.
 * A step of a skill followed (entry.skill): ready for the next one, or better one back, which needs no planned range;
 * where a harder variation would be named, what it still takes to the next one, or to stay at the step's target
 * (targetHint).
 * An easier step of a skill whose goal was reached lately (skill.goalReached) has the hint of any exercise.
 */
export function progressionHint(
  entry: Pick<DayEntry, 'reps' | 'previous' | 'setting' | 'stall' | 'lighterWeek' | 'skill'> & Partial<Pick<DayEntry, 'sets'>>,
  { exercise, date, bands = [], bodyKg = null, harder, units = getUnits() }: HintBasis,
): Hint | null {
  const { measure = 'reps', track = 'sets', setting = null, libraryId = null } = exercise ?? {}
  const assisted = bandOrderOf(exercise) === 'least help first'
  const body = exercise?.bodyweight ? { kg: bodyKg } : null // what its kg are added to
  const last = (entry.previous?.details ?? []).filter((detail): detail is SetDetail & { reps: number } => detail.reps !== null)
  const settingThen = entry.previous?.setting ?? null
  const settingNow = entry.setting?.value ?? null
  const isHarderSet = !!setting && settingThen !== null && isHarder(settingNow, settingThen, setting.harder)
  const hasKg = track === 'weighted' || track === 'weighted_bands'
  const skill = entry.skill?.goalReached && libraryId !== skillOf(entry.skill.id)?.goal ? undefined : entry.skill
  const isBandStep = !!skill && isDoneWithBands(libraryId)
  const step = stepHint(skill)
  const range = hintRange(entry.reps, track, last)
  if (!range) return isHarderSet || (hasKg && entry.lighterWeek) ? null : step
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
  const at = helped ? loadOf(helped, units, bands, false) : banded ? combinationText(banded, bands) : kg === null ? null : kgLoad(kg) // last time's load

  if (isHarderSet) {
    const change = `${settingText(settingThen, setting)} → ${settingText(settingNow, setting)}`
    return { kind: 'stay', text: t.harderSetting(change, planned) }
  }
  if (hasKg && entry.lighterWeek) {
    const { kg, over } = entry.lighterWeek
    if (kg === null) return { kind: 'lighter', kg, text: t.lighterStay(null) }
    return over ? { kind: 'back', kg, text: t.backTo(kgLoad(kg)) } : { kind: 'lighter', kg, text: t.lighterStay(kgLoad(kg)) }
  }
  // A step done with bands: none is no weaker band, but the next step.
  const lessHelp = helped && lowest >= range.max ? nextLessHelp(helped, bands) : null
  const weakerBands = isBandStep && !lessHelp?.length ? null : lessHelp
  if (step && !(isBandStep && step.kind === 'nextStep' && weakerBands)) return step
  if (entry.stall) {
    const { sessions, hard, holding } = entry.stall
    const takeOff = hard && hasKg && kg !== null
    if (takeOff && body?.kg === null && kg > 0) return { kind: 'lighter', text: t.lighterWeek(sessions, t.lessAdded) }
    const lighter = takeOff && body?.kg !== null ? lighterKg(kg, units, body?.kg) : null
    if (lighter === 0) return { kind: 'lighter', kg: null, text: t.lighterWeek(sessions, t.withoutAdded) }
    if (lighter !== null) return { kind: 'lighter', kg: lighter, text: t.lighterWeek(sessions, t.lighterAt(kgLoad(lighter))) }
    if (holding && !hard && lowest < range.max) return { kind: 'stay', text: t.holding(at, sessions) }
    if (takeOff || lowest < range.max) return { kind: 'variation', text: t.tryVariation(sessions, lowest < range.min ? undefined : harder) }
  }
  if (lowest < range.min) {
    return { kind: 'stay', text: t.below(planned, t.amount(lowest, seconds), at, range.min) }
  }
  if (lowest >= range.max) {
    // An effort of 9 or 10 last time: repeat the weight once more before adding (in a stall it was, often enough).
    if (!entry.stall && rpe !== null && rpe >= hardEffort) return { kind: 'repeat', text: t.repeat(planned, rpe) }
    if (hasKg && kg !== null) {
      const next = heavierKg(kg, units) // one step up from what is shown: 40 → 42.5 kg, 185 → 190 lb
      return { kind: 'heavier', kg: next, text: t.heavier(planned, kgLoad(next)) }
    }
    const nextBands = helped ? weakerBands : banded && nextCombination(banded, bands)
    if (nextBands) {
      const ends = combinationRange(nextBands, bands)
      const load = ends && `${combinationText(nextBands, bands)} (${bandRangeText(ends.minKg, ends.maxKg, units)})`
      return { kind: 'bands', bands: nextBands, text: load === null ? t.withoutBand(planned) : helped ? t.lessHelp(planned, load) : t.heavier(planned, load) }
    }
    /** In place of a harder variation. */
    const unhelped = last.filter((set) => !isHelped(set, { track, assisted, libraryId }))
    const session = { amounts: unhelped.map(({ reps }) => reps), sets: last.length, lowest }
    const plannedSets = entry.sets ? setRange(entry.sets).min : 0
    const toTarget = skill && libraryId && date && targetHint(skill, libraryId, session, plannedSets, !isSoonAfter(date, entry.previous!.date), planned)
    const far = lowest >= range.max + 4 ? t.far(lowest, seconds) : ''
    if (setting) {
      const base = settingThen ?? settingNow
      const next = base === null ? null : nextHarder(base, setting)
      if (next !== null) return { kind: 'setting', value: next, text: t.trySetting(planned, settingText(next, setting), far) }
      if (toTarget && toTarget.kind !== 'stay') return toTarget // (at the target, a harder setting is the way on)
      const text =
        base === null
          ? t.settingWay(planned, setting.name, setting.harder, far)
          : t.settingBeyond(planned, setting.name, setting.harder, settingText(base, setting), far)
      return { kind: 'harder', text }
    }
    if (toTarget) return toTarget
    return {
      kind: 'harder',
      text: helped ? t.unassisted(planned, far, harder) : banded ? t.strongestBands(planned, far, harder) : t.harderVariation(planned, far, harder),
    }
  }
  return { kind: 'more', text: t.more(planned, seconds) }
}

/** For a step of a skill: on to the next one, or one back; null while neither is due. */
function stepHint(skill: DayEntry['skill']): Hint | null {
  if (!skill || (skill.standing !== 'ready' && skill.standing !== 'back')) return null
  const { id, to, standing } = skill
  const t = getT().sets.hint
  const names = to.map(exerciseName).join(` ${t.or} `)
  return standing === 'ready' ? { kind: 'nextStep', skill: id, to, text: t.nextStep(names) } : { kind: 'stepBack', skill: id, to, text: t.stepBack(names) }
}

/**
 * For a step of a skill, with the top of the plan reached and no step due: that the goal is reached, when it is that, by
 * last time's session or by something else not long ago; once more when its target was reached; up to what is asked
 * before the next step (upTo, which may be more than the target); else to stay at the target: the next step is planned
 * already, say. After a break, what one could do is to be shown again. session: last time's, with its lowest set.
 */
function targetHint(
  { standing, upTo, goalReached, next = [] }: NonNullable<DayEntry['skill']>,
  exercise: string,
  session: { amounts: number[]; sets: number; lowest: number },
  plannedSets: number,
  isLongAgo: boolean,
  planned: string,
): Hint | null {
  const found = stepOf(exercise)
  if (!found) return null
  const { target } = found.step
  const t = getT().sets.hint
  const isReached = reaches(session, target, plannedSets)
  if (exercise === found.skill.goal && (isReached || goalReached)) {
    const names = next.filter(skillOf).map(skillName)
    return { kind: 'stay', text: t.goalReached(skillName(found.skill.id), names.slice(0, 2).join(` ${t.or} `), names.length > 2) }
  }
  if (standing === 'once') return { kind: 'repeat', text: t.targetOnce }
  if (session.lowest < upTo) {
    const amount = amountText(upTo, exercise)
    return { kind: 'more', text: upTo > target.amount ? t.upToNext(planned, amount) : t.upToTarget(planned, amount) }
  }
  if (isReached && isLongAgo) return { kind: 'repeat', text: t.targetLongAgo }
  return { kind: 'stay', text: t.atTarget(targetText(target, exercise)) }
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
