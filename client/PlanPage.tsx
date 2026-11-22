import { useEffect, useId, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { api } from './api.ts'
import type { Exercise, PlanEntry } from './types.ts'
import { NotLoaded } from './NotLoaded.tsx'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function PlanPage() {
  const [plan, setPlan] = useState<PlanEntry[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [failed, setFailed] = useState(false)

  function reload() {
    setFailed(false)
    api.get<PlanEntry[]>('/api/plan').then(setPlan, () => setFailed(true))
    api.get<Exercise[]>('/api/exercises').then(setExercises, () => {})
  }

  useEffect(reload, [])

  function saveEntry(changed: PlanEntry) {
    setPlan((list) => list.map((entry) => (entry.id === changed.id ? changed : entry)))
    api.put(`/api/plan/${changed.id}`, changed)
  }

  async function addEntry(weekday: number, exerciseId: number) {
    await api.post('/api/plan', { weekday, exerciseId, sets: '', reps: '', notes: '', optional: false })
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
