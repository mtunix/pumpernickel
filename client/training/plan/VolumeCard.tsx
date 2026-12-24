// The plan's weekly volume on More → Plan (PlanPage.tsx): sets per muscle group against the weekly zone, computed by
// plan-volume.ts, with exercises to add where a group falls short.
import { useId, useState } from 'react'
import { ArrowUp, CircleAlert, CircleCheck, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import type { SecondarySets } from '../../../shared/training/week.ts'
import type { AppSettings } from '../../app/app-settings.ts'
import { api } from '../../common/api.ts'
import type { Exercise, Group, PlanEntry } from '../types.ts'
import { weekdayName } from '../../common/dates.ts'
import { usePageData } from '../../common/page-data.ts'
import { formatNumber } from '../../common/units.ts'
import { useT } from '../../i18n/index.ts'
import { candidatesFor, planVolume, type GroupVolume } from './plan-volume.ts'
import { weeklyZone } from '../sets.ts'

/** The weekdays as the API numbers them: 1 = Monday … 7 = Sunday. */
export const weekdays = [1, 2, 3, 4, 5, 6, 7]

/**
 * The plan's sets per muscle group and week against the 8–12 zone (required entries at the lower end of "5–6";
 * optional ones apart). Groups below it get your exercises that train them, best first, to add on a day; groups above
 * it show where their sets come from. Its switch says whether a set counts as half for the muscles that only help, here
 * and in the week and the history (the person's setting secondary_sets).
 */
export function VolumeCard(props: {
  plan: PlanEntry[]
  exercises: Exercise[]
  groups: Group[]
  onAdd?: (weekday: number, exerciseId: number, sets: string) => void // none: an ended plan, nothing to add
}) {
  const t = useT().plan.volume
  const zone = `${weeklyZone.min}–${weeklyZone.max}`
  const settings = usePageData<Partial<AppSettings>>('/api/settings')
  const [chosen, setChosen] = useState<SecondarySets>() // shown until the server has it
  const switchId = useId()
  const counting = chosen ?? settings.data?.secondarySets ?? 'full'
  const volume = planVolume(props.plan, props.exercises, props.groups, counting)
  const below = volume.filter((g) => g.planned < weeklyZone.min)
  const above = volume.filter((g) => g.planned > weeklyZone.max)
  const name = (id: number) => props.exercises.find((e) => e.id === id)?.name ?? ''

  async function choose(secondarySets: SecondarySets) {
    setChosen(secondarySets)
    await settings.save(api.put('/api/settings', { secondarySets }), { answer: true })
    setChosen((last) => (last === secondarySets ? undefined : last))
  }

  if (settings.loading) return null // (not counted one way first and then the other)
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.inZone(volume.length - below.length - above.length, volume.length, zone)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <label htmlFor={switchId} className="text-sm">
              {t.half}
            </label>
            <p id={`${switchId}-note`} className="text-xs text-muted-foreground">
              {t.halfNote}
            </p>
          </div>
          <Switch
            id={switchId}
            aria-describedby={`${switchId}-note`}
            checked={counting === 'half'}
            onCheckedChange={(half) => choose(half ? 'half' : 'full')}
          />
        </div>
        {settings.error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{settings.error}</AlertDescription>
          </Alert>
        )}
        {below.map((group) => (
          <GapRow key={group.id} group={group} volume={volume} counting={counting} {...props} />
        ))}
        {above.map((group) => (
          <div key={group.id} role="group" aria-label={group.name} className="flex flex-col gap-1 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <span className="flex-1 font-medium">{group.name}</span>
              <span className="text-sm tabular-nums">
                {formatNumber(group.planned)} / {zone}
              </span>
              <ArrowUp role="img" aria-label={t.above(weeklyZone.max)} className="size-4 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground">{t.from(group.from.map((f) => `${name(f.exerciseId)} ${formatNumber(f.sets)}`).join(', '))}</p>
          </div>
        ))}
        {!below.length && !above.length && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-success" /> {t.allInZone}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function GapRow(props: {
  group: GroupVolume
  volume: GroupVolume[]
  counting: SecondarySets
  plan: PlanEntry[]
  exercises: Exercise[]
  onAdd?: (weekday: number, exerciseId: number, sets: string) => void
}) {
  const all = useT()
  const t = all.plan.volume
  const { group } = props
  const { onAdd } = props
  const candidates = candidatesFor(group, props.volume, props.exercises, props.plan, props.counting).slice(0, 3)
  const alike = candidates.every(({ sets }) => sets === candidates[0].sets) // else each says its own
  return (
    <div role="group" aria-label={group.name} className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium">{group.name}</span>
        <span className="text-sm tabular-nums">
          <span className="font-semibold">{formatNumber(group.planned)}</span> / {weeklyZone.min}
          {group.optional > 0 && <span className="text-xs text-muted-foreground">{t.optional(formatNumber(group.optional))}</span>}
        </span>
      </div>
      {!onAdd ? null : candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t.noExercise}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{alike ? t.addSets(candidates[0].sets) : t.addSome}</p>
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate) => (
              <CandidateRow
                key={candidate.exercise.id}
                name={candidate.exercise.name}
                note={[
                  ...(alike ? [] : [all.common.sets(candidate.sets)]),
                  candidate.planned ? t.alreadyPlanned : t.newInPlan,
                  ...(candidate.helps && props.counting === 'half' ? [t.countsHalf] : []),
                  ...candidate.over.map(t.alreadyAbove),
                ].join(' · ')}
                onAdd={(weekday) => onAdd(weekday, candidate.exercise.id, String(candidate.sets))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function CandidateRow(props: { name: string; note: string; onAdd: (weekday: number) => void }) {
  const all = useT()
  const t = all.plan.volume
  const [weekday, setWeekday] = useState('')
  return (
    <li className="flex flex-wrap items-center gap-2">
      {/* (where the name would get less than this, the day and the button go below it) */}
      <div className="min-w-0 flex-1 basis-36">
        <div className="text-sm wrap-break-word">{props.name}</div>
        <div className="text-xs text-muted-foreground">{props.note}</div>
      </div>
      <div className="ml-auto flex gap-2">
        <NativeSelect size="sm" aria-label={t.dayFor(props.name)} value={weekday} onChange={(e) => setWeekday(e.target.value)}>
          <NativeSelectOption value="">{t.day}</NativeSelectOption>
          {weekdays.map((day) => (
            <NativeSelectOption key={day} value={day}>
              {weekdayName(day, 'short')}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          variant="outline"
          size="sm"
          aria-label={t.add(props.name)}
          disabled={!weekday}
          onClick={() => {
            props.onAdd(Number(weekday))
            setWeekday('')
          }}
        >
          <Plus /> {all.common.add}
        </Button>
      </div>
    </li>
  )
}
