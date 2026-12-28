// Stall detection (docs/reference/how-it-counts.md, "Stall"): whether an exercise's last sessions brought no progress,
// from its sets as logged. Pure; the server works it out for the Training day, whose next-step hint
// (client/training/progression.ts) says what to do about it.
import { addDays } from '../dates.ts'
import { bandOrderOf, combinationStrength, helpOf } from './bands.ts'
import { beats, bestOf, compareLoad, isHarder, isRanked, rankingOf, type BandEnds, type Leveled, type Ranking, type Setting, type SetValues } from './rules.ts'

/** Sessions in a row without progress that make a stall. */
export const stallSessions = 4
/** Days between two sessions from which on the later one starts anew (also between two that reach a step of a skill). */
export const breakDays = 21
/** The share of its load a session has to drop to be a lighter one on purpose. */
const lighterShare = 0.05
/** How long a lighter week goes, and then the way back from it. */
const lighterDays = 7
/** An effort (RPE) of 9 or 10: hard. */
export const hardEffort = 9

/**
 * A day's sets of an exercise with something noted, the setting then and the effort that applied (null: none).
 * bodyKg: the body weight then, of an exercise whose kg are added to it (none for any other, or before the first
 * weigh-in). cutShort: the exercise was skipped that day after these sets, as a swap halfway does.
 */
export type StallSession = { date: string; sets: SetValues[]; setting: number | null; rpe: number | null; bodyKg?: number | null; cutShort?: boolean }

/** What an exercise logs per set now, and which way its setting is harder. */
export type StallExercise = {
  track: string // 'sets', 'amount', 'weighted', 'bands' or 'weighted_bands'
  assisted?: boolean // with bands: they help
  bodyweight?: boolean // its kg are added to body weight
  easier?: string | null
  countsReps?: boolean // reps within a held set's seconds
  setting?: Setting | null
}

/**
 * sessions: how many in a row without progress (4 or more); since: the last progress; hard: RPE 9+ in half of them or
 * more; held: nothing was lost in the last one: its best set is as good as any at its load and setting, and none at a
 * heavier load or harder setting had as many reps.
 */
export type Stall = { sessions: number; since: string; hard: boolean; held: boolean }

/** A stall as the Training day sends it. holding: held, with a goal to lose weight: then that is the aim, no lack of progress. */
export type DayStall = Omit<Stall, 'held'> & { holding: boolean }

/** A set with the setting and the body weight of its session. */
export type SessionSet = SetValues & Leveled & Pick<StallSession, 'bodyKg'>

export const setsOf = ({ sets, setting, bodyKg }: StallSession): SessionSet[] => sets.map((set) => ({ ...set, setting, bodyKg }))

/**
 * The stall an exercise is in on date `on`, from its sessions before it (oldest first); null for none. The run of
 * sessions starts anew with one whose best set beats the best of the run (rules.ts beats), and with one that is 5 %
 * lighter or more than that, has a harder setting than the one before or comes 21 days or more after it, and after one
 * that holds what the exercise no longer logs. Within the run a session at a lighter load or an easier setting than
 * its best is progress too when it does more than any before it there: a better best set, or more reps in total; unless
 * one at a heavier load or harder setting had at least both already. A session cut short counts only when it is progress:
 * else it is as if it had not been.
 */
export function stallOf(sessions: readonly StallSession[], exercise: StallExercise, bands: readonly BandEnds[], on: string): Stall | null {
  if (!isRanked(exercise.track)) return null
  const ranking = rankingOf(exercise, bands)
  const { harder } = ranking
  // levels: the best set and the most reps in total at each load and setting of the run; stuck: the sessions since the
  // last progress (or since the one the run started with).
  type Level = { best: SessionSet; total: number[] }
  const isLevelOf = (set: SessionSet) => (at: Level) =>
    compareLoad(at.best, set, ranking) === 0 && (!harder || (at.best.setting ?? null) === (set.setting ?? null))
  let run: { best: SessionSet; levels: Level[]; since: string; stuck: StallSession[]; last: StallSession } | null = null
  for (const session of sessions) {
    const sets = setsOf(session)
    const best = bestOf(sets, ranking)
    if (!best) continue
    if (!fits(sets, exercise)) {
      run = null
      continue
    }
    const total = totalAt(best, sets, ranking)
    if (!run && session.cutShort) continue
    if (
      !run ||
      beats(best, run.best, ranking) ||
      (!session.cutShort &&
        (session.date >= addDays(run.last.date, breakDays) ||
          (harder && isHarder(session.setting, run.last.setting, harder)) ||
          isLighter(best, run.best, ranking)))
    ) {
      run = { best, levels: [{ best, total }], since: session.date, stuck: [], last: session }
      continue
    }
    const level: Level | undefined = run.levels.find(isLevelOf(best))
    const [better, more]: [boolean, boolean] = level ? [beats(best, level.best, ranking), isMore(total, level.total)] : [false, false]
    // (No setting before it in the run was easier: a harder one starts the run anew.)
    const wasDoneHarder: boolean = run.levels.some(
      (at) => compareLoad(at.best, best, ranking) >= 0 && !isMore(repsOf(best), repsOf(at.best)) && !isMore(total, at.total),
    )
    const isProgress: boolean = (better || more) && !wasDoneHarder
    if (session.cutShort && !isProgress) continue
    if (!level) run.levels.push({ best, total })
    else {
      if (better) level.best = best
      if (more) level.total = total
    }
    run = { ...run, last: session, ...(isProgress ? { since: session.date, stuck: [] } : { stuck: [...run.stuck, session] }) }
  }
  if (!run || run.stuck.length < stallSessions || on >= addDays(run.last.date, breakDays)) return null
  const hard = run.stuck.filter((session) => session.rpe !== null && session.rpe >= hardEffort).length
  const last = bestOf(setsOf(run.last), ranking)!
  const lost = run.levels.some((at) =>
    isLevelOf(last)(at) ? beats(at.best, last, ranking) : compareLoad(at.best, last, ranking) >= 0 && !isMore(repsOf(last), repsOf(at.best)),
  )
  return { sessions: run.stuck.length, since: run.since, hard: hard * 2 >= run.stuck.length, held: !lost }
}

/**
 * The lighter week that a hard stall asked for, on date `on`: the kg to use, null for without any. For 7 days from its
 * first session those of its last one; then (over) the heaviest of the session that stalled, until 14 days after the
 * first. It lasts as long as every session since the stall was 5 % lighter or more than that one, with less kg; those
 * without any count only where the kg are added to body weight (elsewhere they were forgotten). Null without one, and
 * when other reps were planned on the date it stalled than on `on` (othersPlanned): that load was for those. Sessions
 * cut short are left out.
 */
export function lighterWeek(
  sessions: readonly StallSession[],
  exercise: StallExercise,
  bands: readonly BandEnds[],
  on: string,
  othersPlanned: (date: string) => boolean,
): { kg: number | null; over: boolean } | null {
  const ranking = rankingOf(exercise, bands)
  const best = (session: StallSession) => bestOf(setsOf(session), ranking)
  const heaviest = ({ sets }: StallSession) => Math.max(...sets.map((set) => set.weightKg ?? 0))
  const isLighterThan = (stalled: StallSession) => (session: StallSession) => {
    const [set, than] = [best(session), best(stalled)]
    return !!set && !!than && heaviest(session) < heaviest(stalled) && isLighter(set, than, ranking)
  }
  const whole = sessions.filter(({ cutShort }) => !cutShort)
  const withKg = exercise.bodyweight ? whole : whole.filter(({ sets }) => sets.some((set) => set.weightKg))
  // The first such stall: light sessions can stall as well.
  const at = withKg.findIndex((stalled, i) => {
    const first = withKg.at(i + 1)
    return (
      first &&
      on < addDays(first.date, 2 * lighterDays) &&
      withKg.slice(i + 1).every(isLighterThan(stalled)) &&
      stallOf(sessions.slice(0, sessions.indexOf(stalled) + 1), exercise, bands, first.date)?.hard
    )
  })
  if (at < 0) return null
  const [stalled, first] = withKg.slice(at)
  const kg = heaviest(stalled)
  if (kg === 0 || othersPlanned(stalled.date)) return null
  const over = on >= addDays(first.date, lighterDays)
  return { kg: over ? kg : heaviest(withKg.at(-1)!) || null, over }
}

/**
 * Whether sets hold only what the exercise logs now. Others are from before it changed (kg on one that logs reps, reps
 * in the time no longer counted): ranked with today's they could never be beaten. Help noted as a negative kg goes with
 * bands that help.
 */
export function fits(sets: readonly SetValues[], exercise: StallExercise) {
  const { track, easier, countsReps } = exercise
  const helps = bandOrderOf(exercise) === 'least help first'
  const kg = track === 'weighted' || track === 'weighted_bands'
  const bands = track === 'bands' || track === 'weighted_bands'
  return sets.every(
    (set) =>
      (kg || !set.weightKg || (helps && set.weightKg < 0)) &&
      (bands || !set.bands?.length) &&
      (!!easier || set.easierReps === null) &&
      (!!countsReps || set.timedReps == null),
  )
}

/** The reps of the sets at the best one's load, in the order beats ranks them: in the time, reps (or seconds), easier ones. */
function totalAt(best: SetValues, sets: readonly SetValues[], ranking: Ranking) {
  const alike = sets.filter((set) => compareLoad(set, best, ranking) === 0)
  return alike.map(repsOf).reduce((sum, reps) => sum.map((n, i) => n + reps[i]))
}

const repsOf = ({ timedReps, reps, easierReps }: SetValues) => [timedReps ?? 0, reps ?? 0, easierReps ?? 0]

/** Whether the first of the totals (totalAt) that differ is more. */
function isMore(total: number[], than: number[]) {
  const i = total.findIndex((n, i) => n !== than[i])
  return i >= 0 && total[i] > than[i]
}

/**
 * Whether a set's load is 5 % or more below another's: its kg, at the same kg (or without) its bands, or the help it
 * had. Kg added to body weight (or help) count together with it, for both sets the body weight of the first, the later
 * one (or the one known; for neither, the kg count alone): so only kg taken off make a lighter set, no lighter body.
 */
export function isLighter(set: SessionSet, than: SessionSet, { bands, order }: Ranking) {
  const body = set.bodyKg ?? than.bodyKg ?? 0
  const [load, loadThen] =
    order === 'least help first' ? [-helped(set, bands), -helped(than, bands)] : order === 'kg first' ? [set.weightKg ?? 0, than.weightKg ?? 0] : [0, 0]
  if (load !== loadThen) return load < loadThen && isDrop(body + load, body + loadThen)
  if (order === 'least help first') return false
  return isDrop(combinationStrength(set.bands, bands).strength, combinationStrength(than.bands, bands).strength)
}

/** The middle of an assisted set's help in kg; endless with a band not known (rules.ts ranks it as the most help). */
function helped(set: SetValues, bands: readonly BandEnds[]) {
  const help = helpOf(set, bands)
  return help ? (help.minKg + help.maxKg) / 2 : Infinity
}

/** (To the mg: kg typed in lb are kept exact, and 95 of 100 lb is 5 % less.) */
const isDrop = (load: number, before: number) => load < before && before - load >= Math.abs(before) * lighterShare - 1e-6
