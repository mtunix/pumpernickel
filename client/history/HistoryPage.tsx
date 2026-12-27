import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { usePageData } from '../common/page-data.ts'
import { addDays, formatShortDay, formatWeekdayShort, weekdayName } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { LineChart } from '../common/LineChart.tsx'
import { NutritionHistory } from '../energy/NutritionHistory.tsx'
import { percentOfBody } from '../training/progression.ts'
import { detailsLabel, loadOf, settingText, weeklyZone } from '../training/sets.ts'
import type { Exercise, History, Session, SetDetail } from '../training/types.ts'
import { type Band, type BandOrder, bandOrderOf, combinationRange, helpOf } from '../../shared/training/bands.ts'
import { bestOf } from '../../shared/training/rules.ts'
import { combinationText } from '../training/bands.ts'
import { BandSwatch } from '../training/exercises/BandsCard.tsx'
import { formatNumber, kgToShown, useUnits, weightUnit } from '../common/units.ts'
import { WaistHistory } from '../body/WaistHistory.tsx'
import { WeightHistory } from '../body/WeightHistory.tsx'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { ClimbHistory } from '../training/ClimbHistory.tsx'
import { climbsText } from '../training/gyms.ts'
import { type Gym, topped } from '../../shared/training/climbs.ts'
import { RecordsCard } from '../training/RecordsCard.tsx'

const weekCount = 8
const noExercises: Exercise[] = [] // offline and never loaded: none to pick
const noGyms: Gym[] = []
const noBands: Band[] = [] // offline and never loaded: sets show "Band 3", charts without bands

export function HistoryPage({ today }: { today: string }) {
  const t = useT().history
  const { data: history, failed, reload } = usePageData<History>(`/api/history/${today}?weeks=${weekCount}`)
  const exercises = usePageData<Exercise[]>('/api/exercises').data ?? noExercises

  return (
    <div className="flex flex-col gap-4">
      <NutritionHistory today={today} />
      <WeightHistory today={today} />
      <WaistHistory today={today} />
      <h2 className="mt-2 font-heading text-lg font-semibold">{t.training.title}</h2>
      {failed && <NotLoaded what={t.training.notLoaded} onRetry={reload} />}
      {history && <GroupWeeks history={history} />}
      {history && <TrainingDays history={history} today={today} />}
      <ClimbHistory today={today} />
      <RecordsCard exercises={exercises} today={today} />
      <ExerciseProgress exercises={exercises} />
    </div>
  )
}

/** "2 Nov" as two short lines, so 8 weeks fit next to each other on a phone. */
function WeekHeader({ start }: { start: string }) {
  const [day, month] = formatShortDay(start).split(' ')
  return (
    <th scope="col" className="pb-1 text-center text-[11px] leading-tight font-normal text-muted-foreground max-[374px]:text-[10px] max-[374px]:tracking-tight">
      {day}
      <br />
      {month}
    </th>
  )
}

function zoneOf(sets: number) {
  if (sets === 0) return undefined
  if (sets < weeklyZone.min) return 'low'
  return sets <= weeklyZone.max ? 'in' : 'high'
}

const zoneStyle = {
  low: 'bg-(--zone-low) text-(--zone-low-ink)',
  in: 'bg-(--zone-in) text-(--zone-in-ink)',
  high: 'bg-(--zone-high) text-(--zone-high-ink)',
}

function GroupWeeks({ history }: { history: History }) {
  const t = useT().history.groupWeeks
  const zoneLabel = { low: '', in: t.inZone, high: t.above(weeklyZone.max) }
  const groups = history.weeks[0]?.groups ?? []
  const { min, max } = weeklyZone
  // With half sets (secondary groups counted so) there is a 7.5 between 1–7 and 8–12.
  const halves = history.weeks.some((week) => week.groups.some((group) => group.setsDone % 1 !== 0))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description(weeklyZone.min, weeklyZone.max)}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* The weeks share what the names leave, however small the phone: this week, the last one, is never cut off. */}
        <table aria-label={t.table} className="w-full table-fixed border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-[30%]">
                <span className="sr-only">{t.group}</span>
              </th>
              {history.weeks.map((week) => (
                <WeekHeader key={week.start} start={week.start} />
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group, row) => (
              <tr key={group.id}>
                <th scope="row" className="pr-0.5 text-left text-xs leading-tight font-normal wrap-anywhere hyphens-auto max-[374px]:text-[11px]">
                  {group.name}
                </th>
                {history.weeks.map((week) => {
                  const sets = week.groups[row].setsDone
                  const zone = zoneOf(sets)
                  const cell = t.cell(group.name, formatShortDay(week.start), formatNumber(sets))
                  return (
                    <td
                      key={week.start}
                      aria-label={`${cell}${zone ? zoneLabel[zone] : ''}`}
                      title={cell}
                      className={cn(
                        'h-7 rounded-md text-center text-xs font-medium tabular-nums max-[374px]:text-[10px] max-[374px]:tracking-tight',
                        zone ? zoneStyle[zone] : 'text-muted-foreground',
                      )}
                    >
                      {sets ? formatNumber(sets) : '·'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <LegendSwatch zone="low" label={halves ? `< ${min}` : `1–${min - 1}`} />
          <LegendSwatch zone="in" label={t.zone(weeklyZone.min, weeklyZone.max)} />
          <LegendSwatch zone="high" label={halves ? `> ${max}` : `${max + 1}+`} />
        </div>
      </CardContent>
    </Card>
  )
}

function LegendSwatch({ zone, label }: { zone: 'low' | 'in' | 'high'; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('size-3 rounded-sm', zoneStyle[zone])} />
      {label}
    </span>
  )
}

const weekdays = [1, 2, 3, 4, 5, 6, 7]

function TrainingDays({ history, today }: { history: History; today: string }) {
  const t = useT().history.trainingDays
  const setsOn = new Map(history.trainingDays.map((day) => [day.date, day.setsDone]))
  // The day's highest effort, shown in its square.
  const effortOn = new Map(history.trainingDays.map((day) => [day.date, Math.max(0, ...(day.efforts ?? []).map((e) => e.rpe)) || null]))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>
          <span>{t.count(history.trainingDays.length, weekCount)}</span>
          {t.effortNote}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table aria-label={t.table} className="w-full border-separate border-spacing-0.5">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{t.weekday}</span>
              </th>
              {history.weeks.map((week) => (
                <WeekHeader key={week.start} start={week.start} />
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdays.map((weekday) => (
              <tr key={weekday}>
                <th scope="row" className="pr-2 text-left text-xs font-normal text-muted-foreground">
                  {weekdayName(weekday, 'short')}
                </th>
                {history.weeks.map((week) => {
                  const date = addDays(week.start, weekday - 1)
                  const sets = setsOn.get(date)
                  const rpe = effortOn.get(date)
                  const state = date > today ? t.upcoming : sets ? t.sets(sets, rpe ?? null) : t.rest
                  return (
                    <td key={date} aria-label={`${formatWeekdayShort(date)}: ${state}`} title={`${formatWeekdayShort(date)}: ${state}`} className="h-5 p-0">
                      <div
                        aria-hidden="true"
                        className={cn(
                          'mx-auto flex size-4 items-center justify-center rounded-sm text-[10px] leading-none font-semibold text-(--zone-in-ink) tabular-nums',
                          sets ? 'bg-(--zone-in)' : 'bg-muted',
                          date > today && 'opacity-40',
                          date === today && 'ring-2 ring-ring',
                        )}
                      >
                        {sets ? rpe : null}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}

function ExerciseProgress({ exercises }: { exercises: Exercise[] }) {
  const t = useT().history.progress
  const [exerciseId, setExerciseId] = useState('')
  // Only the chosen exercise's: a late answer for one chosen before never shows under it.
  const sessions = usePageData<Session[]>(exerciseId ? `/api/exercises/${exerciseId}/sessions` : null).data
  const bands = usePageData<Band[]>('/api/bands').data ?? noBands // archived ones too: the sets done with them name them
  const gyms = usePageData<Gym[]>('/api/gyms').data ?? noGyms
  const chosen = exercises.find((exercise) => String(exercise.id) === exerciseId)
  const measure = chosen?.measure ?? 'reps'
  const order = bandOrderOf(chosen)

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <NativeSelect className="w-full" aria-label={t.exercise} value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
          <NativeSelectOption value="">{t.choose}</NativeSelectOption>
          {exercises.map((exercise) => (
            <NativeSelectOption key={exercise.id} value={exercise.id}>
              {exercise.archived ? t.archived(exercise.name) : exercise.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {sessions?.length === 0 && <p className="text-muted-foreground">{t.noSets}</p>}
        {sessions && sessions.length > 0 && (
          <SessionChart
            sessions={sessions}
            measure={measure}
            bodyweight={chosen?.bodyweight ?? false}
            setting={chosen?.setting ?? null}
            banded={chosen?.track === 'bands'}
            order={order}
            bands={bands}
          />
        )}
        {sessions && sessions.length > 0 && (
          <SessionTable sessions={sessions} measure={measure} setting={chosen?.setting ?? null} bands={bands} gyms={gyms} order={order} />
        )}
      </CardContent>
    </Card>
  )
}

const maxOf = (values: (number | null)[]) => {
  const numbers = values.filter((value) => value !== null)
  return numbers.length ? Math.max(...numbers) : null
}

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

/**
 * Charts the most telling measure that was logged: the boulders topped, else for exercises with bands the strongest bands of each session (its
 * best set's: their middle as the line, their range shaded; those of an assisted one help, so the least of them, with
 * less higher up and a set without any as 0), else weight if any, else reps within held sets (hip dips),
 * else reps (or seconds), else sets. The bands of an exercise with kg too are in the tooltip. Exercises whose kg are
 * added to body weight can show the heaviest set as % of body
 * weight instead. Changes of the setting are marked.
 */
function SessionChart({
  sessions,
  measure,
  bodyweight,
  setting,
  banded,
  order,
  bands,
}: {
  sessions: Session[]
  measure: Exercise['measure']
  bodyweight: boolean
  setting: Exercise['setting']
  banded: boolean
  order: BandOrder
  bands: readonly Band[]
}) {
  const t = useT().history.progress
  const [ofBody, setOfBody] = useState(false)
  const units = useUnits()
  const unit = weightUnit(units)
  const oldestFirst = [...sessions].reverse()
  // Of the sessions with a point only: a change at one the chart leaves out shows from its next one on.
  const marksOf = (points: { date: string }[]) =>
    settingMarks(
      oldestFirst.filter((session) => points.some((point) => point.date === session.date)),
      setting,
    )
  const assisted = order === 'least help first'
  const ranking = { harder: null, order, bands } // of one session's sets, all at one setting
  // (a session from before its boulders were noted has none to chart: left out, not 0)
  const climbed = oldestFirst.flatMap(({ date, climbs }) => (climbs?.length ? [{ date, value: climbs.reduce((sum, row) => sum + topped(row), 0) }] : []))
  if (climbed.length) return <LineChart label={t.toppedPerSession} unit={t.unitBoulders} points={climbed} {...marksOf(climbed)} />
  if (banded) {
    // Each session's best set, with its bands' range when known.
    const strongest = oldestFirst.flatMap((session) => {
      const best = bestOf(session.details, ranking)
      const range = best && (assisted ? helpOf(best, bands) : combinationRange(best.bands ?? [], bands))
      return best && range
        ? [{ date: session.date, load: loadOf(best, units, bands, assisted), low: kgToShown(range.minKg, units), high: kgToShown(range.maxKg, units) }]
        : []
    })
    if (strongest.length) {
      const marks = marksOf(strongest)
      const notes = Object.fromEntries(strongest.map((point) => [point.date, [point.load, marks.notes[point.date]].filter(Boolean).join(' · ')]))
      return (
        <LineChart
          label={assisted ? t.leastHelp(unit) : t.strongestBands(unit)}
          unit={unit}
          points={strongest.map((point) => ({ date: point.date, value: (point.low + point.high) / 2 }))}
          range={{ points: strongest, label: t.bandsRange }}
          upsideDown={assisted}
          markers={marks.markers}
          notes={notes}
        />
      )
    }
  }
  /** With the bands of each session's best set in the tooltip, for an exercise with kg and bands. */
  function withBands(points: { date: string }[]) {
    const { markers, notes } = marksOf(points)
    if (order === 'kg first')
      for (const session of oldestFirst) {
        const ids = bestOf(session.details, ranking)?.bands
        if (ids?.length) notes[session.date] = [combinationText(ids, bands), notes[session.date]].filter(Boolean).join(' · ')
      }
    return { markers, notes }
  }
  const percents = oldestFirst
    .map((s) => ({ date: s.date, value: percentOfBody(maxOf(s.details.map((d) => d.weightKg)), s.bodyKg) }))
    .filter((point): point is { date: string; value: number } => point.value !== null)
  if (bodyweight && percents.length)
    return (
      <div className="flex flex-col gap-2">
        <div role="group" aria-label={t.chartIn} className="flex self-end rounded-md border p-0.5 text-xs">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={ofBody === value}
              className={cn('rounded px-2 py-1', ofBody === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
              onClick={() => setOfBody(value)}
            >
              {value ? t.percentOfBody : unit}
            </button>
          ))}
        </div>
        {ofBody ? (
          <LineChart label={t.heaviestPercent(unit)} unit="%" points={percents} fromZero={false} {...withBands(percents)} />
        ) : (
          <SessionChart sessions={sessions} measure={measure} bodyweight={false} setting={setting} banded={banded} order={order} bands={bands} />
        )}
      </div>
    )
  const heaviest = oldestFirst.map((s) => {
    const kg = maxOf(s.details.map((d) => d.weightKg))
    return { date: s.date, value: kg === null ? null : kgToShown(kg, units) }
  })
  const mostReps = oldestFirst.map((s) => ({ date: s.date, value: maxOf(s.details.map((d) => d.reps)) }))
  const mostTimedReps = oldestFirst.map((s) => ({ date: s.date, value: maxOf(s.details.map((d) => d.timedReps ?? null)) }))
  const logged = (points: { date: string; value: number | null }[]) => points.filter((point): point is { date: string; value: number } => point.value !== null)

  if (logged(heaviest).length) return <LineChart label={t.heaviest(unit)} unit={unit} points={logged(heaviest)} {...withBands(logged(heaviest))} />
  if (logged(mostTimedReps).length)
    return <LineChart label={t.mostTimedReps} unit={t.unitReps} points={logged(mostTimedReps)} {...withBands(logged(mostTimedReps))} />
  if (logged(mostReps).length && measure === 'seconds')
    return <LineChart label={t.longestHold} unit={t.unitSeconds} points={logged(mostReps)} {...withBands(logged(mostReps))} />
  if (logged(mostReps).length) return <LineChart label={t.mostReps} unit={t.unitReps} points={logged(mostReps)} {...withBands(logged(mostReps))} />
  return (
    <LineChart label={t.setsPerSession} unit={t.unitSets} points={oldestFirst.map((s) => ({ date: s.date, value: s.setsDone }))} {...withBands(oldestFirst)} />
  )
}

function SessionTable({
  sessions,
  measure,
  setting,
  bands,
  gyms,
  order,
}: {
  sessions: Session[]
  measure: Exercise['measure']
  setting: Exercise['setting']
  bands: readonly Band[]
  gyms: readonly Gym[]
  order: BandOrder
}) {
  const {
    common,
    history: { progress: t },
  } = useT()
  const units = useUnits()
  return (
    <table aria-label={t.sessions} className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground">
        <tr>
          <th className="pb-1 font-normal">{common.date}</th>
          <th className="pb-1 font-normal">{t.sets}</th>
          <th className="pb-1 font-normal">{t.details}</th>
        </tr>
      </thead>
      <tbody>
        {sessions.map((session) => {
          const chips = order === 'kg first' && session.details.some((detail) => detail.bands?.length)
          const sets = chips ? '' : detailsLabel(session.details, measure, units, bands, order === 'least help first')
          const more = [climbsText(session.climbs ?? [], gyms), sets, settingText(session.setting, setting), session.rpe ? `RPE ${session.rpe}` : '']
            .filter(Boolean)
            .join(' · ')
          return (
            <tr key={session.date} className="border-t">
              <td className="py-1.5 pr-3 whitespace-nowrap">{formatWeekdayShort(session.date)}</td>
              <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">{common.sets(session.setsDone)}</td>
              <td className="py-1.5 text-muted-foreground">
                {chips && <KgAndBands details={session.details} measure={measure} bands={bands} />}
                {chips && more && ' · '}
                {more}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** The sets of a session with kg and bands: the sets with the same bands together, their reps and kg, then the bands as a chip. */
function KgAndBands({ details, measure, bands }: { details: SetDetail[]; measure: Exercise['measure']; bands: readonly Band[] }) {
  const units = useUnits()
  const groups: SetDetail[][] = []
  for (const detail of details) {
    if (!detail.bands?.length && !detailsLabel([detail], measure, units)) continue // nothing noted
    const group = groups.at(-1)
    if (group && String(group[0].bands ?? []) === String(detail.bands ?? [])) group.push(detail)
    else groups.push([detail])
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {groups.map((group) => (
        <span key={group[0].setNumber} className="inline-flex flex-wrap items-center gap-1">
          {detailsLabel(group, measure, units)}
          {!!group[0].bands?.length && (
            <span className="inline-flex items-center gap-1 rounded-full border px-1.5 text-xs">
              {group[0].bands.map((id, i) => (
                <BandSwatch key={i} colour={bands.find((band) => band.id === id)?.colour} className="size-3" />
              ))}
              {combinationText(group[0].bands, bands)}
            </span>
          )}
        </span>
      ))}
    </span>
  )
}
