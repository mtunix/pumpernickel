import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { addDays, formatShortDay, formatWeekdayShort } from './dates.ts'
import { LineChart } from './LineChart.tsx'
import { NutritionHistory } from './NutritionHistory.tsx'
import { percentOfBody } from './progression.ts'
import { detailsLabel, settingText, weeklyZone } from './sets.ts'
import type { Exercise, History, Session } from './types.ts'
import { kgToShown, useUnits, weightUnit } from './units.ts'
import { WaistHistory } from './WaistHistory.tsx'
import { WeightHistory } from './WeightHistory.tsx'
import { NotLoaded } from './NotLoaded.tsx'
import { RecordsCard } from './RecordsCard.tsx'

const weekCount = 8

export function HistoryPage({ today }: { today: string }) {
  const [history, setHistory] = useState<History>()
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    api.get<History>(`/api/history/${today}?weeks=${weekCount}`).then(setHistory, () => setFailed(true))
    api.get<Exercise[]>('/api/exercises').then(setExercises, () => {})
  }, [today])

  return (
    <div className="flex flex-col gap-4">
      <NutritionHistory today={today} />
      <WeightHistory today={today} />
      <WaistHistory today={today} />
      <h2 className="mt-2 font-heading text-lg font-semibold">Training</h2>
      {failed && !history && <NotLoaded what="The training history" />}
      {history && <GroupWeeks history={history} />}
      {history && <TrainingDays history={history} today={today} />}
      <RecordsCard exercises={exercises} today={today} />
      <ExerciseProgress exercises={exercises} />
    </div>
  )
}

/** "2 Nov" as two short lines, so 8 weeks fit next to each other on a phone. */
function WeekHeader({ start }: { start: string }) {
  const [day, month] = formatShortDay(start).split(' ')
  return (
    <th scope="col" className="px-0.5 pb-1 text-center text-[11px] leading-tight font-normal text-muted-foreground">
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

const zoneLabel = { low: '', in: ', in zone', high: `, above ${weeklyZone.max}` }

function GroupWeeks({ history }: { history: History }) {
  const groups = history.weeks[0]?.groups ?? []
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Muscle groups per week</h2>
        <CardDescription>
          Done sets per week. {weeklyZone.min}–{weeklyZone.max} is the zone.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table aria-label="Sets per muscle group and week" className="w-full border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Muscle group</span>
              </th>
              {history.weeks.map((week) => (
                <WeekHeader key={week.start} start={week.start} />
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group, row) => (
              <tr key={group.id}>
                <th scope="row" className="pr-2 text-left text-xs leading-tight font-normal">
                  {group.name}
                </th>
                {history.weeks.map((week) => {
                  const sets = week.groups[row].setsDone
                  const zone = zoneOf(sets)
                  return (
                    <td
                      key={week.start}
                      aria-label={`${group.name}, week of ${formatShortDay(week.start)}: ${sets} sets${zone ? zoneLabel[zone] : ''}`}
                      title={`${group.name}, week of ${formatShortDay(week.start)}: ${sets} sets`}
                      className={cn(
                        'h-7 min-w-7 rounded-md text-center text-xs font-medium tabular-nums',
                        zone ? zoneStyle[zone] : 'text-muted-foreground',
                      )}
                    >
                      {sets || '·'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <LegendSwatch zone="low" label={`1–${weeklyZone.min - 1}`} />
          <LegendSwatch zone="in" label={`${weeklyZone.min}–${weeklyZone.max} zone`} />
          <LegendSwatch zone="high" label={`${weeklyZone.max + 1}+`} />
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

const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function TrainingDays({ history, today }: { history: History; today: string }) {
  const setsOn = new Map(history.trainingDays.map((day) => [day.date, day.setsDone]))
  // The day's highest effort, shown in its square.
  const effortOn = new Map(history.trainingDays.map((day) => [day.date, Math.max(0, ...(day.efforts ?? []).map((e) => e.rpe)) || null]))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Training days</h2>
        <CardDescription>
          <span>
            {history.trainingDays.length} training days in {weekCount} weeks
          </span>
          . The number is the day's highest effort (RPE).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table aria-label="Training days" className="w-full border-separate border-spacing-0.5">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Weekday</span>
              </th>
              {history.weeks.map((week) => (
                <WeekHeader key={week.start} start={week.start} />
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdayNames.map((weekdayName, weekday) => (
              <tr key={weekdayName}>
                <th scope="row" className="pr-2 text-left text-xs font-normal text-muted-foreground">
                  {weekdayName}
                </th>
                {history.weeks.map((week) => {
                  const date = addDays(week.start, weekday)
                  const sets = setsOn.get(date)
                  const rpe = effortOn.get(date)
                  const state = date > today ? 'upcoming' : sets ? `${sets} sets${rpe ? `, RPE ${rpe}` : ''}` : 'rest'
                  return (
                    <td
                      key={date}
                      aria-label={`${formatWeekdayShort(date)}: ${state}`}
                      title={`${formatWeekdayShort(date)}: ${state}`}
                      className="h-5 p-0"
                    >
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
  const [exerciseId, setExerciseId] = useState('')
  const [sessions, setSessions] = useState<Session[]>()
  const chosen = exercises.find((exercise) => String(exercise.id) === exerciseId)
  const measure = chosen?.measure ?? 'reps'

  function choose(id: string) {
    setExerciseId(id)
    setSessions(undefined)
    if (id) api.get<Session[]>(`/api/exercises/${id}/sessions`).then(setSessions)
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Exercise progress</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <NativeSelect
          className="w-full"
          aria-label="Exercise"
          value={exerciseId}
          onChange={(e) => choose(e.target.value)}
        >
          <NativeSelectOption value="">Choose an exercise…</NativeSelectOption>
          {exercises.map((exercise) => (
            <NativeSelectOption key={exercise.id} value={exercise.id}>
              {exercise.archived ? `${exercise.name} (archived)` : exercise.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {sessions?.length === 0 && <p className="text-muted-foreground">No sets logged yet.</p>}
        {sessions && sessions.length > 0 && (
          <SessionChart sessions={sessions} measure={measure} bodyweight={chosen?.bodyweight ?? false} setting={chosen?.setting ?? null} />
        )}
        {sessions && sessions.length > 0 && <SessionTable sessions={sessions} measure={measure} setting={chosen?.setting ?? null} />}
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
 * Charts the most telling measure that was logged: weight if any, else reps within held sets (hip dips), else reps (or
 * seconds), else sets. Exercises whose
 * kg are added to body weight can show the heaviest set as % of body weight instead. Changes of the setting are marked.
 */
function SessionChart({
  sessions,
  measure,
  bodyweight,
  setting,
}: {
  sessions: Session[]
  measure: Exercise['measure']
  bodyweight: boolean
  setting: Exercise['setting']
}) {
  const [ofBody, setOfBody] = useState(false)
  const units = useUnits()
  const unit = weightUnit(units)
  const oldestFirst = [...sessions].reverse()
  const marks = settingMarks(oldestFirst, setting)
  const percents = oldestFirst
    .map((s) => ({ date: s.date, value: percentOfBody(maxOf(s.details.map((d) => d.weightKg)), s.bodyKg) }))
    .filter((point): point is { date: string; value: number } => point.value !== null)
  if (bodyweight && percents.length)
    return (
      <div className="flex flex-col gap-2">
        <div role="group" aria-label="Chart in" className="flex self-end rounded-md border p-0.5 text-xs">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={ofBody === value}
              className={cn('rounded px-2 py-1', ofBody === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
              onClick={() => setOfBody(value)}
            >
              {value ? '% body weight' : unit}
            </button>
          ))}
        </div>
        {ofBody ? (
          <LineChart label={`Heaviest set, body + ${unit} as % of body weight`} unit="%" points={percents} fromZero={false} {...marks} />
        ) : (
          <SessionChart sessions={sessions} measure={measure} bodyweight={false} setting={setting} />
        )}
      </div>
    )
  const heaviest = oldestFirst.map((s) => {
    const kg = maxOf(s.details.map((d) => d.weightKg))
    return { date: s.date, value: kg === null ? null : kgToShown(kg, units) }
  })
  const mostReps = oldestFirst.map((s) => ({ date: s.date, value: maxOf(s.details.map((d) => d.reps)) }))
  const mostTimedReps = oldestFirst.map((s) => ({ date: s.date, value: maxOf(s.details.map((d) => d.timedReps ?? null)) }))
  const logged = (points: { date: string; value: number | null }[]) =>
    points.filter((point): point is { date: string; value: number } => point.value !== null)

  if (logged(heaviest).length) return <LineChart label={`Heaviest set per session (${unit})`} unit={unit} points={logged(heaviest)} {...marks} />
  if (logged(mostTimedReps).length)
    return <LineChart label="Most reps within a held set" unit="reps" points={logged(mostTimedReps)} {...marks} />
  if (logged(mostReps).length && measure === 'seconds')
    return <LineChart label="Longest hold (s)" unit="s" points={logged(mostReps)} {...marks} />
  if (logged(mostReps).length) return <LineChart label="Most reps in a set" unit="reps" points={logged(mostReps)} {...marks} />
  return (
    <LineChart label="Sets per session" unit="sets" points={oldestFirst.map((s) => ({ date: s.date, value: s.setsDone }))} {...marks} />
  )
}

function SessionTable({ sessions, measure, setting }: { sessions: Session[]; measure: Exercise['measure']; setting: Exercise['setting'] }) {
  const units = useUnits()
  return (
    <table aria-label="Sessions" className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground">
        <tr>
          <th className="pb-1 font-normal">Date</th>
          <th className="pb-1 font-normal">Sets</th>
          <th className="pb-1 font-normal">Details</th>
        </tr>
      </thead>
      <tbody>
        {sessions.map((session) => (
          <tr key={session.date} className="border-t">
            <td className="py-1.5 pr-3 whitespace-nowrap">{formatWeekdayShort(session.date)}</td>
            <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">
              {session.setsDone} {session.setsDone === 1 ? 'set' : 'sets'}
            </td>
            <td className="py-1.5 text-muted-foreground">
              {[detailsLabel(session.details, measure, units), settingText(session.setting, setting), session.rpe ? `RPE ${session.rpe}` : '']
                .filter(Boolean)
                .join(' · ')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
