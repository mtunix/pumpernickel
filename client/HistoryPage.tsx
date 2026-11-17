import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { addDays, formatShortDay, formatWeekdayShort } from './dates.ts'
import { LineChart } from './LineChart.tsx'
import { weeklyZone } from './sets.ts'
import type { Exercise, History, Session } from './types.ts'
import { WeightHistory } from './WeightHistory.tsx'

const weekCount = 8

export function HistoryPage({ today }: { today: string }) {
  const [history, setHistory] = useState<History>()
  const [exercises, setExercises] = useState<Exercise[]>([])

  useEffect(() => {
    api.get<History>(`/api/history/${today}?weeks=${weekCount}`).then(setHistory)
    api.get<Exercise[]>('/api/exercises').then(setExercises)
  }, [today])

  return (
    <div className="flex flex-col gap-4">
      {history && <GroupWeeks history={history} />}
      {history && <TrainingDays history={history} today={today} />}
      <ExerciseProgress exercises={exercises} />
      <WeightHistory today={today} />
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Your data</h2>
          <CardDescription>Download everything, e.g. as an extra backup or for a spreadsheet.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href="/api/export.json" download>
              <Download /> All data (JSON)
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href="/api/export.csv" download>
              <Download /> Logged sets (CSV)
            </a>
          </Button>
        </CardContent>
      </Card>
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
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Training days</h2>
        <CardDescription>
          {history.trainingDays.length} training days in {weekCount} weeks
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
                  const state = date > today ? 'upcoming' : sets ? `${sets} sets` : 'rest'
                  return (
                    <td
                      key={date}
                      aria-label={`${formatWeekdayShort(date)}: ${state}`}
                      title={`${formatWeekdayShort(date)}: ${state}`}
                      className="h-5 p-0"
                    >
                      <div
                        className={cn(
                          'mx-auto size-4 rounded-sm',
                          sets ? 'bg-(--zone-in)' : 'bg-muted',
                          date > today && 'opacity-40',
                          date === today && 'ring-2 ring-ring',
                        )}
                      />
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
  const measure = exercises.find((exercise) => String(exercise.id) === exerciseId)?.measure ?? 'reps'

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
        {sessions && sessions.length > 0 && <SessionChart sessions={sessions} measure={measure} />}
        {sessions && sessions.length > 0 && <SessionTable sessions={sessions} measure={measure} />}
      </CardContent>
    </Card>
  )
}

const maxOf = (values: (number | null)[]) => {
  const numbers = values.filter((value) => value !== null)
  return numbers.length ? Math.max(...numbers) : null
}

/** Charts the most telling measure that was logged: weight if any, else reps (or seconds), else sets. */
function SessionChart({ sessions, measure }: { sessions: Session[]; measure: Exercise['measure'] }) {
  const oldestFirst = [...sessions].reverse()
  const heaviest = oldestFirst.map((s) => ({ date: s.date, value: maxOf(s.details.map((d) => d.weightKg)) }))
  const mostReps = oldestFirst.map((s) => ({ date: s.date, value: maxOf(s.details.map((d) => d.reps)) }))
  const logged = (points: { date: string; value: number | null }[]) =>
    points.filter((point): point is { date: string; value: number } => point.value !== null)

  if (logged(heaviest).length) return <LineChart label="Heaviest set per session (kg)" unit="kg" points={logged(heaviest)} />
  if (logged(mostReps).length && measure === 'seconds')
    return <LineChart label="Longest hold (s)" unit="s" points={logged(mostReps)} />
  if (logged(mostReps).length) return <LineChart label="Most reps in a set" unit="reps" points={logged(mostReps)} />
  return (
    <LineChart label="Sets per session" unit="sets" points={oldestFirst.map((s) => ({ date: s.date, value: s.setsDone }))} />
  )
}

function detailSummary(session: Session, measure: Exercise['measure']) {
  const reps = session.details.map((detail) => detail.reps).filter((value) => value !== null)
  const best = maxOf(session.details.map((detail) => detail.weightKg))
  return [reps.length ? `${reps.join(', ')} ${measure === 'seconds' ? 's' : 'reps'}` : '', best !== null ? `best ${best} kg` : '']
    .filter(Boolean)
    .join(' · ')
}

function SessionTable({ sessions, measure }: { sessions: Session[]; measure: Exercise['measure'] }) {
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
            <td className="py-1.5 text-muted-foreground">{detailSummary(session, measure)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
