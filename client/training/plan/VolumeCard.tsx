// The plan's weekly volume on More → Plan (PlanPage.tsx): sets per muscle group against the weekly zone, computed by
// plan-volume.ts, with exercises to add where a group falls short.
import { useState } from 'react'
import { ArrowUp, CircleCheck, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import type { Exercise, Group, PlanEntry } from '../types.ts'
import { weekdayName } from '../../common/dates.ts'
import { useT } from '../../i18n/index.ts'
import { candidatesFor, planVolume, setsToAdd, type GroupVolume } from './plan-volume.ts'
import { weeklyZone } from '../sets.ts'

/** The weekdays as the API numbers them: 1 = Monday … 7 = Sunday. */
export const weekdays = [1, 2, 3, 4, 5, 6, 7]

/**
 * The plan's sets per muscle group and week against the 8–12 zone (required entries at the lower end of "5–6";
 * optional ones apart). Groups below it get your exercises that train them, best first, to add on a day; groups above
 * it show where their sets come from.
 */
export function VolumeCard(props: {
  plan: PlanEntry[]
  exercises: Exercise[]
  groups: Group[]
  onAdd?: (weekday: number, exerciseId: number, sets: string) => void // none: an ended plan, nothing to add
}) {
  const t = useT().plan.volume
  const zone = `${weeklyZone.min}–${weeklyZone.max}`
  const volume = planVolume(props.plan, props.exercises, props.groups)
  const below = volume.filter((g) => g.planned < weeklyZone.min)
  const above = volume.filter((g) => g.planned > weeklyZone.max)
  const name = (id: number) => props.exercises.find((e) => e.id === id)?.name ?? ''
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.inZone(volume.length - below.length - above.length, volume.length, zone)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {below.map((group) => (
          <GapRow key={group.id} group={group} volume={volume} {...props} />
        ))}
        {above.map((group) => (
          <div key={group.id} role="group" aria-label={group.name} className="flex flex-col gap-1 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <span className="flex-1 font-medium">{group.name}</span>
              <span className="text-sm tabular-nums">
                {group.planned} / {zone}
              </span>
              <ArrowUp role="img" aria-label={t.above(weeklyZone.max)} className="size-4 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground">{t.from(group.from.map((f) => `${name(f.exerciseId)} ${f.sets}`).join(', '))}</p>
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
  plan: PlanEntry[]
  exercises: Exercise[]
  onAdd?: (weekday: number, exerciseId: number, sets: string) => void
}) {
  const t = useT().plan.volume
  const { group } = props
  const { onAdd } = props
  const candidates = candidatesFor(group, props.volume, props.exercises, props.plan).slice(0, 3)
  const sets = setsToAdd(group)
  return (
    <div role="group" aria-label={group.name} className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium">{group.name}</span>
        <span className="text-sm tabular-nums">
          <span className="font-semibold">{group.planned}</span> / {weeklyZone.min}
          {group.optional > 0 && <span className="text-xs text-muted-foreground">{t.optional(group.optional)}</span>}
        </span>
      </div>
      {!onAdd ? null : candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t.noExercise}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{t.addSets(sets)}</p>
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate) => (
              <CandidateRow
                key={candidate.exercise.id}
                name={candidate.exercise.name}
                note={[candidate.planned ? t.alreadyPlanned : t.newInPlan, ...candidate.over.map(t.alreadyAbove)].join(' · ')}
                onAdd={(weekday) => onAdd(weekday, candidate.exercise.id, String(sets))}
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
    <li className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{props.name}</div>
        <div className="text-xs text-muted-foreground">{props.note}</div>
      </div>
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
    </li>
  )
}
