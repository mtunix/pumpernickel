// Which chart shows how an exercise's sessions developed (ExerciseProgress.tsx).
import type { LineChart } from '../common/LineChart.tsx'
import { kgToShown, type UnitSystem, weightUnit } from '../common/units.ts'
import type { Messages } from '../i18n/en/index.ts'
import { combinationText } from '../training/bands.ts'
import { percentOfBody } from '../training/progression.ts'
import { loadOf, settingText } from '../training/sets.ts'
import type { Exercise, Session, SetDetail } from '../training/types.ts'
import { type Band, type BandOrder, combinationRange, helpOf } from '../../shared/training/bands.ts'
import { topped } from '../../shared/training/climbs.ts'
import { bestOf } from '../../shared/training/rules.ts'

type Chart = Parameters<typeof LineChart>[0]
type Point = Chart['points'][number]

/** What of an exercise decides on its chart. banded: done with bands alone, without kg. */
export type ChartedExercise = Pick<Exercise, 'measure' | 'setting'> & { bodyweight: boolean; banded: boolean; order: BandOrder }

/**
 * Where the setting changed between sessions, oldest first ("55 cm" from the first session at it), and each session's
 * setting for the tooltip: a level-up makes the reps drop, which the chart should not show as a step back.
 */
export function settingMarks(oldestFirst: Session[], setting: Exercise['setting']) {
  const markers: { date: string; label: string }[] = []
  const notes: Record<string, string> = {}
  if (!setting) return { markers, notes }
  oldestFirst.forEach((session, i) => {
    const label = settingText(session.setting, setting)
    if (label) notes[session.date] = label
    if (i > 0 && label && session.setting !== oldestFirst[i - 1].setting) markers.push({ date: session.date, label })
  })
  return { markers, notes }
}

/** The highest value of each session's sets, of the sessions that have one. */
function highestOf(sessions: Session[], valueOf: (set: SetDetail, session: Session) => number | null): Point[] {
  return sessions.flatMap((session) => {
    const values = session.details.map((set) => valueOf(set, session)).filter((value) => value !== null)
    return values.length ? [{ date: session.date, value: Math.max(...values) }] : []
  })
}

/**
 * The most telling measure that was logged: the boulders topped, else for exercises with bands the strongest bands of
 * each session (its best set's: their middle as the line, their range shaded; those of an assisted one help, so the
 * least of them, with less higher up and a set without any as 0), else weight if any, else reps within held sets (hip
 * dips), else reps (or seconds), else sets. The bands of an exercise with kg too are in the tooltip. Changes of the
 * setting are marked. percentOfBody: the heaviest set as % of body weight, for kg that are added to it.
 */
export function sessionChart(
  sessions: Session[],
  { measure, bodyweight, setting, banded, order }: ChartedExercise,
  bands: readonly Band[],
  units: UnitSystem,
  t: Messages['history']['progress'],
): { chart: Chart; percentOfBody?: Chart } {
  const unit = weightUnit(units)
  const oldestFirst = [...sessions].reverse()
  const assisted = order === 'least help first'
  const ranking = { harder: null, order, bands } // of one session's sets, all at one setting

  // Of the sessions with a point only: a change at one the chart leaves out shows from its next one on.
  const marksOf = (points: { date: string }[]) =>
    settingMarks(
      oldestFirst.filter((session) => points.some((point) => point.date === session.date)),
      setting,
    )
  /** With the bands of each session's best set in the tooltip, for an exercise with kg and bands. */
  function withBands(points: Point[]) {
    const { markers, notes } = marksOf(points)
    if (order === 'kg first')
      for (const session of oldestFirst) {
        const ids = bestOf(session.details, ranking)?.bands
        if (ids?.length) notes[session.date] = [combinationText(ids, bands), notes[session.date]].filter(Boolean).join(' · ')
      }
    return { points, markers, notes }
  }

  // (a session from before its boulders were noted has none to chart: left out, not 0)
  const climbed = oldestFirst.flatMap(({ date, climbs }) => (climbs?.length ? [{ date, value: climbs.reduce((sum, row) => sum + topped(row), 0) }] : []))
  if (climbed.length) return { chart: { label: t.toppedPerSession, unit: t.unitBoulders, points: climbed, ...marksOf(climbed) } }

  // Each session's best set, with its bands' range when known.
  const strongest = !banded
    ? []
    : oldestFirst.flatMap((session) => {
        const best = bestOf(session.details, ranking)
        const range = best && (assisted ? helpOf(best, bands) : combinationRange(best.bands ?? [], bands))
        return best && range
          ? [{ date: session.date, load: loadOf(best, units, bands, assisted), low: kgToShown(range.minKg, units), high: kgToShown(range.maxKg, units) }]
          : []
      })
  if (strongest.length) {
    const { markers, notes } = marksOf(strongest)
    return {
      chart: {
        label: assisted ? t.leastHelp(unit) : t.strongestBands(unit),
        unit,
        points: strongest.map((point) => ({ date: point.date, value: (point.low + point.high) / 2 })),
        range: { points: strongest, label: t.bandsRange },
        upsideDown: assisted,
        markers,
        notes: Object.fromEntries(strongest.map((point) => [point.date, [point.load, notes[point.date]].filter(Boolean).join(' · ')])),
      },
    }
  }

  const heaviest = highestOf(oldestFirst, (set) => set.weightKg)
  if (heaviest.length) {
    const percents = bodyweight ? highestOf(oldestFirst, (set, session) => percentOfBody(set.weightKg, session.bodyKg)) : []
    return {
      chart: { label: t.heaviest(unit), unit, ...withBands(heaviest.map(({ date, value }) => ({ date, value: kgToShown(value, units) }))) },
      ...(percents.length && { percentOfBody: { label: t.heaviestPercent(unit), unit: '%', fromZero: false, ...withBands(percents) } }),
    }
  }
  const mostTimedReps = highestOf(oldestFirst, (set) => set.timedReps ?? null)
  if (mostTimedReps.length) return { chart: { label: t.mostTimedReps, unit: t.unitReps, ...withBands(mostTimedReps) } }
  const mostReps = highestOf(oldestFirst, (set) => set.reps)
  if (mostReps.length)
    return {
      chart: { ...(measure === 'seconds' ? { label: t.longestHold, unit: t.unitSeconds } : { label: t.mostReps, unit: t.unitReps }), ...withBands(mostReps) },
    }
  return { chart: { label: t.setsPerSession, unit: t.unitSets, ...withBands(oldestFirst.map(({ date, setsDone }) => ({ date, value: setsDone }))) } }
}
