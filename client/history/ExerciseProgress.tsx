// "Exercise progress" on History: pick an exercise, see how its sessions developed.
import { useState } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { formatWeekdayShort } from '../common/dates.ts'
import { LineChart } from '../common/LineChart.tsx'
import { usePageData } from '../common/page-data.ts'
import { useUnits, weightUnit } from '../common/units.ts'
import { useT } from '../i18n/index.ts'
import { combinationText } from '../training/bands.ts'
import { BandSwatch } from '../training/exercises/BandsCard.tsx'
import { climbsText } from '../training/gyms.ts'
import { detailsLabel, settingText } from '../training/sets.ts'
import type { Exercise, Session, SetDetail } from '../training/types.ts'
import { type Band, type BandOrder, bandOrderOf } from '../../shared/training/bands.ts'
import type { Gym } from '../../shared/training/climbs.ts'
import { type ChartedExercise, sessionChart } from './session-chart.ts'

const noGyms: Gym[] = []
const noBands: Band[] = [] // offline and never loaded: sets show "Band 3", charts without bands

/** One exercise's sessions: the chart of its most telling measure (session-chart.ts) and the table. */
export function ExerciseProgress({ exercises }: { exercises: Exercise[] }) {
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
            exercise={{ measure, bodyweight: chosen?.bodyweight ?? false, setting: chosen?.setting ?? null, banded: chosen?.track === 'bands', order }}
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

/** The sessions' chart (sessionChart); one with its kg as % of body weight too has a switch between the two. */
function SessionChart(props: { sessions: Session[]; exercise: ChartedExercise; bands: readonly Band[] }) {
  const t = useT().history.progress
  const units = useUnits()
  const [ofBody, setOfBody] = useState(false)
  const { chart, percentOfBody } = sessionChart(props.sessions, props.exercise, props.bands, units, t)
  if (!percentOfBody) return <LineChart {...chart} />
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
            {value ? t.percentOfBody : weightUnit(units)}
          </button>
        ))}
      </div>
      <LineChart {...(ofBody ? percentOfBody : chart)} />
    </div>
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
