import { useEffect, useId, useState } from 'react'
import { ArrowUp, CircleCheck, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { api } from './api.ts'
import type { Exercise, Group, PlanEntry } from './types.ts'
import { NotLoaded } from './NotLoaded.tsx'
import { candidatesFor, planVolume, setsToAdd, type GroupVolume } from './plan-volume.ts'
import { weeklyZone } from './sets.ts'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function PlanPage() {
  const [plan, setPlan] = useState<PlanEntry[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [failed, setFailed] = useState(false)

  function reload() {
    setFailed(false)
    api.get<PlanEntry[]>('/api/plan').then(setPlan, () => setFailed(true))
    api.get<Exercise[]>('/api/exercises').then(setExercises, () => {})
    api.get<Group[]>('/api/groups').then(setGroups, () => {})
  }

  useEffect(reload, [])

  function saveEntry(changed: PlanEntry) {
    setPlan((list) => list.map((entry) => (entry.id === changed.id ? changed : entry)))
    api.put(`/api/plan/${changed.id}`, changed)
  }

  async function addEntry(weekday: number, exerciseId: number, sets = '') {
    // Reps as the exercise is planned elsewhere, if it is.
    const reps = sets ? (plan.find((entry) => entry.exerciseId === exerciseId)?.reps ?? '') : ''
    await api.post('/api/plan', { weekday, exerciseId, sets, reps, notes: '', optional: false })
    reload()
  }

  async function removeEntry(entry: PlanEntry) {
    await api.delete(`/api/plan/${entry.id}`)
    reload()
  }

  const exerciseName = (id: number) => exercises.find((exercise) => exercise.id === id)?.name ?? ''

  if (failed) return <NotLoaded what="The plan" onRetry={reload} />
  return (
    <div className="flex flex-col gap-4">
      {groups.length > 0 && exercises.length > 0 && (
        <VolumeCard plan={plan} exercises={exercises} groups={groups} onAdd={addEntry} />
      )}
      {weekdays.map((dayName, index) => {
        const entries = plan.filter((entry) => entry.weekday === index + 1)
        return (
          <Card key={dayName} role="region" aria-label={dayName}>
            <CardHeader>
              <h2 className="font-heading text-base font-semibold">{dayName}</h2>
              <CardAction>
                {entries.length > 0 ? (
                  <Badge variant="secondary">
                    {entries.length} {entries.length === 1 ? 'exercise' : 'exercises'}
                  </Badge>
                ) : (
                  <Badge variant="outline">Rest day</Badge>
                )}
              </CardAction>
            </CardHeader>
            {entries.length > 0 && (
              <CardContent className="flex flex-col gap-3">
                {entries.map((entry) => (
                  <PlanEntryFields
                    key={entry.id}
                    entry={entry}
                    name={exerciseName(entry.exerciseId)}
                    onSave={saveEntry}
                    onRemove={() => removeEntry(entry)}
                  />
                ))}
              </CardContent>
            )}
            <CardFooter className="border-t bg-muted/50 py-3">
              <AddEntryForm
                exercises={exercises.filter((exercise) => !exercise.archived)}
                onAdd={(exerciseId) => addEntry(index + 1, exerciseId)}
              />
            </CardFooter>
          </Card>
        )
      })}
    </div>
  )
}

/** Text fields are saved when they lose focus, the switch right away. */
function PlanEntryFields(props: {
  entry: PlanEntry
  name: string
  onSave: (entry: PlanEntry) => void
  onRemove: () => void
}) {
  const [draft, setDraft] = useState(props.entry)
  const optionalId = useId()

  function saveIfChanged() {
    if (JSON.stringify(draft) !== JSON.stringify(props.entry)) props.onSave(draft)
  }

  function textField(field: 'sets' | 'reps' | 'notes', label: string, className: string) {
    return (
      <Input
        aria-label={label}
        placeholder={label}
        className={className}
        value={draft[field]}
        onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
        onBlur={saveIfChanged}
      />
    )
  }

  function toggleOptional(optional: boolean) {
    const changed = { ...draft, optional }
    setDraft(changed)
    props.onSave(changed)
  }

  return (
    <fieldset aria-label={props.name} className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{props.name}</span>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Remove" onClick={props.onRemove}>
          <Trash2 />
        </Button>
      </div>
      <div className="flex gap-2">
        {textField('sets', 'Sets', 'w-20 bg-background')}
        <span className="self-center text-muted-foreground">×</span>
        {textField('reps', 'Reps', 'flex-1 bg-background')}
      </div>
      {textField('notes', 'Notes', 'bg-background')}
      <div className="flex items-center gap-2">
        <Switch id={optionalId} checked={draft.optional} onCheckedChange={toggleOptional} />
        <label htmlFor={optionalId} className="text-sm text-muted-foreground">
          Optional
        </label>
      </div>
    </fieldset>
  )
}

function AddEntryForm(props: { exercises: Exercise[]; onAdd: (exerciseId: number) => void }) {
  const [exerciseId, setExerciseId] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onAdd(Number(exerciseId))
    setExerciseId('')
  }

  return (
    <form className="flex w-full gap-2" onSubmit={submit}>
      <NativeSelect
        className="flex-1 bg-background"
        aria-label="Exercise to add"
        value={exerciseId}
        onChange={(e) => setExerciseId(e.target.value)}
        required
      >
        <NativeSelectOption value="">Add exercise…</NativeSelectOption>
        {props.exercises.map((exercise) => (
          <NativeSelectOption key={exercise.id} value={exercise.id}>
            {exercise.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline">
        <Plus /> Add
      </Button>
    </form>
  )
}

/**
 * The plan's sets per muscle group and week against the 8–12 zone (required entries at the lower end of "5–6";
 * optional ones apart). Groups below it get your exercises that train them, best first, to add on a day; groups above
 * it show where their sets come from.
 */
function VolumeCard(props: {
  plan: PlanEntry[]
  exercises: Exercise[]
  groups: Group[]
  onAdd: (weekday: number, exerciseId: number, sets: string) => void
}) {
  const volume = planVolume(props.plan, props.exercises, props.groups)
  const below = volume.filter((g) => g.planned < weeklyZone.min)
  const above = volume.filter((g) => g.planned > weeklyZone.max)
  const name = (id: number) => props.exercises.find((e) => e.id === id)?.name ?? ''
  return (
    <Card role="region" aria-label="Weekly volume">
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Weekly volume</h2>
        <CardDescription>
          Planned sets per muscle group: {volume.length - below.length - above.length} of {volume.length} in the{' '}
          {weeklyZone.min}–{weeklyZone.max} zone.
        </CardDescription>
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
                {group.planned} / {weeklyZone.min}–{weeklyZone.max}
              </span>
              <ArrowUp role="img" aria-label={`Above ${weeklyZone.max}`} className="size-4 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground">
              From {group.from.map((f) => `${name(f.exerciseId)} ${f.sets}`).join(', ')}.
            </p>
          </div>
        ))}
        {!below.length && !above.length && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-primary" /> Every group is in the zone.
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
  onAdd: (weekday: number, exerciseId: number, sets: string) => void
}) {
  const { group } = props
  const candidates = candidatesFor(group, props.volume, props.exercises, props.plan).slice(0, 3)
  const sets = setsToAdd(group)
  return (
    <div role="group" aria-label={group.name} className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium">{group.name}</span>
        <span className="text-sm tabular-nums">
          <span className="font-semibold">{group.planned}</span> / {weeklyZone.min}
          {group.optional > 0 && <span className="text-xs text-muted-foreground"> (+{group.optional} optional)</span>}
        </span>
      </div>
      {candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">No exercise trains it yet (More → Exercises).</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Add {sets} {sets === 1 ? 'set' : 'sets'}, e.g.:
          </p>
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate) => (
              <CandidateRow
                key={candidate.exercise.id}
                name={candidate.exercise.name}
                note={[candidate.planned ? 'already planned' : 'new in the plan', ...candidate.over.map((g) => `${g} already above`)].join(' · ')}
                onAdd={(weekday) => props.onAdd(weekday, candidate.exercise.id, String(sets))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function CandidateRow(props: { name: string; note: string; onAdd: (weekday: number) => void }) {
  const [weekday, setWeekday] = useState('')
  return (
    <li className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{props.name}</div>
        <div className="text-xs text-muted-foreground">{props.note}</div>
      </div>
      <NativeSelect size="sm" aria-label={`Day for ${props.name}`} value={weekday} onChange={(e) => setWeekday(e.target.value)}>
        <NativeSelectOption value="">Day…</NativeSelectOption>
        {weekdays.map((day, index) => (
          <NativeSelectOption key={day} value={index + 1}>
            {day.slice(0, 3)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Add ${props.name}`}
        disabled={!weekday}
        onClick={() => {
          props.onAdd(Number(weekday))
          setWeekday('')
        }}
      >
        <Plus /> Add
      </Button>
    </li>
  )
}
