// How the Training screen shows and reads sets. What a set means (done, which details are kept, what a set may
// hold) is in shared/training/rules.ts, shared with the server.
import { isDone, isKg, isRanked, isReps, setRange } from '../../shared/training/rules.ts'
import { getT } from '../i18n/index.ts'
import type { DayEntry, Exercise, SetDetail, Setting, Track } from './types.ts'
import { formatWeight, getUnits, inputNumber, kgToShown, shownToKg, type UnitSystem, weightUnit } from '../common/units.ts'
import { type Band, type BandOrder, compareHelp, fitsBands } from '../../shared/training/bands.ts'
import { combinationText } from './bands.ts'

/** Sets per muscle group and week that count as enough: the 8–12 "goldilocks" zone. */
export const weeklyZone = { min: 8, max: 12 }

/** Whether an exercise notes something per set: not one logged as sets alone, nor bouldering (its boulders are the session's). */
export const notesSets = (track: Track | undefined) => track !== undefined && isRanked(track)

/** "0 / 1 set", "2 / 5–6 sets", "1 set" (no plan) */
export function setsLabel(setsDone: number, sets: string) {
  const t = getT().sets
  if (!sets) return t.done(setsDone)
  return t.ofPlanned(setsDone, sets, setRange(sets).max)
}

/**
 * What of a day is still to do, in the order to do it: the plan's, one swapped in in the place of its planned one, and the
 * other extras without a set before the first optional entry. The server has those after the whole plan.
 */
export function stillToDo(entries: readonly DayEntry[]) {
  const left = entries.filter((entry) => !entry.skipped && !isDone(entry.setsDone, entry.sets))
  const isAdded = (entry: DayEntry) => entry.extra && entry.insteadOf === undefined
  const [planned, extras] = [left.filter((entry) => !isAdded(entry)), left.filter(isAdded)]
  const optional = planned.findIndex((entry) => entry.optional)
  const at = optional < 0 ? planned.length : optional
  return [...planned.slice(0, at), ...extras, ...planned.slice(at)]
}

/** The exercise swapped in for a skipped one, while undoing the swap takes nothing else with it: without a set. */
export const swappedIn = (skipped: DayEntry, entries: readonly DayEntry[]) =>
  entries.find((entry) => entry.insteadOf === skipped.exerciseId && !entry.setsDone && !entry.climbs?.length)?.exerciseId

/** A setting's value (or a detail as a field holds it), to 2 decimals: "55", "22.5" ("22,5" in German). */
const kgText = (value: number) => inputNumber(value, 2)

/** A load as shown in sets, to 2 decimals, without its unit: "22.5" (kg), "185" (lb). */
const loadNumber = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2, unit: false })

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

/** What a load field shows: the kg (or lb) to 2 decimals, "" for nothing noted. */
export const loadText = (kg: number | null, units: UnitSystem = getUnits()) => (kg === null ? '' : inputNumber(kgToShown(kg, units), 2))

/**
 * A load as typed in the unit shown (kg or lb), with a decimal point or comma: that number; null when empty, undefined
 * when it is no number (yet, as in "22,") or more than a set can hold (the server would refuse it).
 */
export function parseLoad(text: string, units: UnitSystem = getUnits()) {
  const trimmed = text.trim().replace(',', '.')
  if (!trimmed) return null
  return /^-?\d{1,4}(\.\d{1,2})?$/.test(trimmed) && isKg(shownToKg(Number(trimmed), units)) ? Number(trimmed) : undefined
}

/**
 * A load as typed, in kg: typed in lb it is the exact kg (185 lb = 83.91458… kg), so it shows as typed again. filled: the
 * kg the field may have been filled from. The one it shows is kept exactly: 84 kg are 185.19 lb, which would be 84.0008 kg.
 */
export function parseKg(text: string, units: UnitSystem = getUnits(), ...filled: (number | null | undefined)[]) {
  const shown = parseLoad(text, units)
  if (typeof shown !== 'number') return shown
  return filled.find((kg) => kg != null && shown === parseLoad(loadText(kg, units), units)) ?? shownToKg(shown, units)
}

/** Reps and the easier variation's reps of a set: "4 + 4"; just "4" without easier reps, "–" for not noted. */
const repsText = (detail: Pick<SetDetail, 'reps' | 'easierReps'>) =>
  detail.easierReps === null ? String(detail.reps ?? '–') : `${detail.reps ?? '–'} + ${detail.easierReps}`

/** A held set with the reps done in its time: "12 in 45 s"; "45 s" without reps, "12 reps" without seconds. */
function timedText(detail: Pick<SetDetail, 'reps' | 'easierReps' | 'timedReps'>) {
  const t = getT().sets
  const time = detail.reps === null && detail.easierReps === null ? null : `${repsText(detail)} ${t.secondsUnit}`
  if (detail.timedReps == null) return time ?? '–' // missing in days cached before reps in the time
  return time ? t.inTime(String(detail.timedReps), time) : t.reps(detail.timedReps)
}

/** What a set was done with: "60 kg + Red", its kg or its bands (with the bands) alone; neither: null, or "no band" when they would have helped. */
export function loadOf(set: SetShown, units: UnitSystem, bands: readonly Band[] | undefined, assisted: boolean) {
  const t = getT().sets
  const load = [
    set.weightKg === null ? '' : formatWeight(set.weightKg, units, { digits: 2 }),
    bands !== undefined && set.bands?.length ? combinationText(set.bands, bands) : '',
  ].filter(Boolean)
  return load.length ? load.join(t.bandsJoin) : assisted && !set.bands?.length ? t.noBand : null
}

/**
 * The noted sets in short: "12, 12, 10 × 25 kg", "8 × 20, 6 × 22.5 kg", "12, 10 reps", "30, 25 s", "4 + 4, 4 + 3 reps"
 * (then the easier variation), "12 in 45 s, 10 in 40 s" (reps within held sets); with the bands (all of them, archived
 * ones too) the bands used where kg would be: "12, 10 × Red + Blue", "12 × Red, 10 × Red + Red", after the kg of a set
 * with both: "5, 5 × 60 kg + Red". Sets with nothing
 * noted are left out; "–" stands for reps not noted. assisted (the bands help): a set without says so, "5 × no band".
 */
export function detailsLabel(details: SetDetail[], measure: Exercise['measure'], units: UnitSystem = getUnits(), bands?: readonly Band[], assisted = false) {
  const withBands = (detail: SetDetail) => bands !== undefined && !!detail.bands?.length
  const noted = details.filter(
    (detail) => detail.reps !== null || detail.weightKg !== null || detail.easierReps !== null || detail.timedReps != null || withBands(detail),
  )
  if (!noted.length) return ''
  const t = getT().sets
  const seconds = measure === 'seconds'
  const timed = noted.some((detail) => detail.timedReps != null)
  const amount = (detail: SetDetail) =>
    timed ? timedText(detail) : detail.reps === null && detail.easierReps === null ? '–' : seconds ? `${repsText(detail)} ${t.secondsUnit}` : repsText(detail)
  if (assisted || noted.some(withBands)) {
    // What each set was done with: its kg and its bands, whichever it has.
    const load = (detail: SetDetail) => loadOf(detail, units, bands, assisted) ?? ''
    const loads = new Set(noted.map(load))
    if (loads.size === 1) return `${noted.map(amount).join(t.separator)} × ${load(noted[0])}`
    return noted.map((detail) => (load(detail) ? `${amount(detail)} × ${load(detail)}` : amount(detail))).join(t.separatorMixed)
  }
  const weights = new Set(noted.map((detail) => detail.weightKg))
  if (weights.size === 1) {
    const [kg] = weights
    if (kg === null && timed) return noted.map(amount).join(t.separator)
    if (kg === null && !seconds && noted.length === 1 && noted[0].reps === 1 && noted[0].easierReps === null) return t.reps(1)
    if (kg === null) return `${noted.map(repsText).join(t.separator)} ${seconds ? t.secondsUnit : t.repsUnit}`
    return `${noted.map(amount).join(t.separator)} × ${loadNumber(kg, units)} ${weightUnit(units)}`
  }
  return `${noted.map((detail) => (detail.weightKg === null ? amount(detail) : `${amount(detail)} × ${loadNumber(detail.weightKg, units)}`)).join(t.separatorMixed)} ${weightUnit(units)}`
}

/** The set the next one is probably like: the set before it today, else the same set last time (or its last set). */
function setLikeNext(entry: Pick<DayEntry, 'setsDone' | 'details' | 'previous'>) {
  const last = entry.previous?.details ?? []
  return entry.details.find((detail) => detail.setNumber === entry.setsDone) ?? last.find((detail) => detail.setNumber === entry.setsDone + 1) ?? last.at(-1)
}

/** What the next set probably is: like the set before it (setLikeNext), else the planned reps when they are a single number. */
export function suggestedSet(entry: Pick<DayEntry, 'setsDone' | 'details' | 'previous' | 'reps'>) {
  const like = setLikeNext(entry)
  if (like) {
    const { reps, weightKg, easierReps, timedReps, bands } = like
    return { reps, weightKg, easierReps, timedReps, bands: bands ?? null }
  }
  const planned = entry.reps.match(/^\s*(\d+)\s*$/)?.[1]
  return { reps: planned ? Number(planned) : null, weightKg: null, easierReps: null, timedReps: null, bands: null }
}

/**
 * The bands of the next set before any are picked: those of the set it is like (suggestedSet), while they can still be
 * picked (none archived since, no more than owned), else none. An assisted set is without a band only after one done
 * without any help today; else undefined asks for them (set-fields.ts valuesOf), so once a session: last time's sets
 * may be from before the bands helped, and one without is the best there is.
 */
export function suggestedBands(entry: Pick<DayEntry, 'setsDone' | 'details' | 'previous'>, bands: readonly Band[], assisted: boolean) {
  const like = setLikeNext(entry)
  const inUse = bands.filter((band) => !band.archived)
  if (like?.bands?.length && fitsBands(like.bands, inUse)) return like.bands
  const today = entry.details.find((detail) => detail.setNumber === entry.setsDone)
  const unassistedToday = !!today && !today.bands?.length && (today.weightKg ?? 0) >= 0
  return assisted && !unassistedToday ? undefined : null
}

// milestones have no easier reps, reps in the time or bands
type SetShown = { reps: number | null; weightKg: number | null; easierReps?: number | null; timedReps?: number | null; bands?: number[] | null }

/**
 * One set in short: "1 × 45 kg", "10 s × 15 kg", "45 kg" (reps not noted), "15 reps", "30 s", "4 + 4 reps",
 * "12 reps in 45 s"; with the bands (all of them, archived ones too) the bands used where kg would be: "12 × Red + Blue",
 * or after them: "5 × 60 kg + Red"; assisted (the bands help) without one: "8 × no band".
 */
export function setLabel(set: SetShown, measure: Exercise['measure'], units: UnitSystem = getUnits(), bands?: readonly Band[], assisted = false) {
  const t = getT().sets
  const load = loadOf(set, units, bands, assisted)
  const easierReps = set.easierReps ?? null
  const timedReps = set.timedReps ?? null
  if (timedReps !== null) {
    const reps = t.reps(timedReps)
    const amount = set.reps === null && easierReps === null ? reps : t.inTime(reps, `${repsText({ reps: set.reps, easierReps })} ${t.secondsUnit}`)
    return load === null ? amount : `${amount} × ${load}`
  }
  const noReps = set.reps === null && easierReps === null
  const reps = repsText({ reps: set.reps, easierReps })
  const amount = noReps ? '' : measure === 'seconds' ? `${reps} ${t.secondsUnit}` : reps
  if (load === null) return measure === 'seconds' || noReps ? amount : `${amount} ${t.repsUnit}`
  return amount ? `${amount} × ${load}` : load
}

/**
 * What a record gained on the one before: "60 → 55 cm" (a harder setting), "Red + Red → Red + Blue" (other bands, with
 * the bands given; when they help, at last "Red → no band"), "+9 kg", "+2 reps" (more reps within a held set),
 * "+3 reps", "+5 s" (more reps at the same kg), "+1 easier rep" (same reps, more of the easier variation).
 */
export function recordGain(
  record: SetShown & { setting?: number | null },
  before: SetShown & { setting?: number | null },
  measure: Exercise['measure'],
  setting: Setting | null = null,
  units: UnitSystem = getUnits(),
  bands?: readonly Band[],
  order: BandOrder = 'strongest first',
) {
  const [now, then] = [record.setting ?? null, before.setting ?? null]
  if (setting && now !== null && now !== then) return then === null ? settingText(now, setting) : `${kgText(then)} → ${settingText(now, setting)}`
  const kg = (record.weightKg ?? 0) - (before.weightKg ?? 0)
  if (order === 'least help first') {
    const [loadNow, loadThen] = [record, before].map((set) => loadOf(set, units, bands, true))
    if (compareHelp(record, before, bands ?? [])) return `${loadThen} → ${loadNow}`
  } else {
    const [bandsNow, bandsThen] = [record.bands ?? [], before.bands ?? []].map((ids) => (bands !== undefined && ids.length ? combinationText(ids, bands) : ''))
    if (bandsNow && bandsNow !== bandsThen && !(kg && order === 'kg first')) return bandsThen ? `${bandsThen} → ${bandsNow}` : bandsNow
    if (kg) return formatWeight(kg, units, { digits: 2, signed: true })
  }
  const t = getT().sets.gain
  const timed = (record.timedReps ?? 0) - (before.timedReps ?? 0)
  if (timed) return t.reps(timed)
  const seconds = measure === 'seconds'
  const reps = (record.reps ?? 0) - (before.reps ?? 0)
  if (reps) return seconds ? t.seconds(reps) : t.reps(reps)
  const easier = (record.easierReps ?? 0) - (before.easierReps ?? 0)
  return seconds ? t.easierSeconds(easier) : t.easierReps(easier)
}
