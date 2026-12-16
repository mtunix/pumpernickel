import { useEffect, useId, useState } from 'react'
import { Archive, ArchiveRestore, CircleAlert, Copy, Library, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { api } from './api.ts'
import { ExerciseActivityFields, useTrainingActivities } from './ExerciseActivityFields.tsx'
import { SettingInputs } from './SettingInputs.tsx'
import { LibrarySheet } from './setup/LibrarySheet.tsx'
import { starterGroups } from '../server/starter/groups.ts'
import type { Exercise, Group } from './types.ts'
import { useUnits, weightUnit } from './units.ts'

// What Today asks for per set, as one choice: track, for the tracked ones what the number counts, and for held ones
// whether the reps done in that time are counted too (side plank hip dips).
const perSetChoices = (unit: string) => [
  { value: 'sets', label: 'just the set' },
  { value: 'amount reps', label: 'reps' },
  { value: 'amount seconds', label: 'seconds' },
  { value: 'amount seconds reps', label: 'seconds + reps in that time' },
  { value: 'weighted reps', label: `reps + ${unit}` },
  { value: 'weighted seconds', label: `seconds + ${unit}` },
  { value: 'weighted seconds reps', label: `seconds + reps in that time + ${unit}` },
]
const perSetOf = (exercise: Exercise) =>
  exercise.track === 'sets'
    ? 'sets'
    : `${exercise.track} ${exercise.measure}${exercise.measure === 'seconds' && exercise.countsReps ? ' reps' : ''}`

function withPerSet(exercise: Exercise, choice: string): Exercise {
  const [track, measure = exercise.measure, reps] = choice.split(' ') as [Exercise['track'], Exercise['measure']?, string?]
  return { ...exercise, track, measure, countsReps: track === 'sets' ? exercise.countsReps : reps === 'reps' }
}

export function ExercisesPage() {
  const unit = weightUnit(useUnits())
  const [groups, setGroups] = useState<Group[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false) // groups and exercises read: their empty states may show
  const [libraryOpen, setLibraryOpen] = useState(false)
  const training = useTrainingActivities(setError)

  function reload() {
    Promise.all([api.get<Group[]>('/api/groups'), api.get<Exercise[]>('/api/exercises')]).then(([groups, exercises]) => {
      setGroups(groups)
      setExercises(exercises)
      setLoaded(true)
    })
    training.reload()
  }

  useEffect(reload, [])

  /** Sends a change that is already shown. If the server refuses it, says why and shows what the server has. */
  async function save(request: Promise<unknown>) {
    try {
      await request
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      reload()
      return false
    }
  }

  /** Sends an addition or deletion, then shows the result. */
  async function saveAndReload(request: Promise<unknown>) {
    const saved = await save(request)
    if (saved) reload()
    return saved
  }

  function saveExercise(changed: Exercise) {
    // Show the change right away, so a quick second tick builds on the first.
    setExercises((list) => list.map((exercise) => (exercise.id === changed.id ? changed : exercise)))
    return save(api.put(`/api/exercises/${changed.id}`, changed))
  }

  function saveGroup(changed: Group) {
    setGroups((list) => list.map((group) => (group.id === changed.id ? changed : group)))
    return save(api.put(`/api/groups/${changed.id}`, changed))
  }

  function toggleGroup(exercise: Exercise, groupId: number) {
    const groupIds = exercise.groupIds.includes(groupId)
      ? exercise.groupIds.filter((id) => id !== groupId)
      : [...exercise.groupIds, groupId]
    saveExercise({ ...exercise, groupIds })
  }

  const byName = [...exercises].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })) // A–Z
  const active = byName.filter((exercise) => !exercise.archived)
  const archived = byName.filter((exercise) => exercise.archived)

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Exercises</h2>
          <CardDescription className="col-span-2">Tick the muscle groups each exercise trains: a set counts for all of them.</CardDescription>
          <CardAction className="row-span-1">
            <Button variant="outline" size="sm" onClick={() => setLibraryOpen(true)}>
              <Library /> Add from library
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">How exercises work</summary>
            <p className="mt-2">
              Per set, log says what Today asks for per set (reps, seconds, {unit}: it suggests the next set from the one before
              or last time). With an easier variation each set is noted as reps + easier reps, like 4 pistols + 4 box
              pistols; "seconds + reps in that time" notes both, like 12 hip dips in a 45 s side plank. Below that: the
              activity a done set counts as, and its minutes incl. rest. "{unit} added to body weight" also shows sets as % of
              body weight (pull-ups, hangs); "Own effort" gives the exercise its own RPE per day, apart from the rest
              (bouldering). "Harder by" names what makes it harder without {unit}, like feet to hands in cm on pike push-ups,
              and the step of one level-up: Today keeps its value from the day you change it, and records count the
              harder setting first. Copy makes a new exercise with the same settings.
            </p>
          </details>
          {loaded && active.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No exercises yet. Add common ones from the library, or type a name below.
            </p>
          )}
          {active.map((exercise) => (
            <fieldset key={exercise.id} aria-label={exercise.name} className="flex flex-col gap-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <NameInput
                  label="Exercise name"
                  name={exercise.name}
                  onSave={(name) => saveExercise({ ...exercise, name })}
                />
                <CopyButton
                  name={exercise.name}
                  onCopy={(name) => saveAndReload(api.post(`/api/exercises/${exercise.id}/copy`, { name }))}
                />
                <ConfirmButton
                  icon={<Archive />}
                  buttonLabel="Archive"
                  title={`Archive "${exercise.name}"?`}
                  description="It leaves the plan. Its logged sets stay, and you can restore it."
                  actionLabel="Archive"
                  onConfirm={() => saveExercise({ ...exercise, archived: true })}
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {groups.map((group) => (
                  <GroupChip
                    key={group.id}
                    name={group.name}
                    checked={exercise.groupIds.includes(group.id)}
                    onChange={() => toggleGroup(exercise, group.id)}
                  />
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Per set, log
                <NativeSelect
                  size="sm"
                  aria-label="Per set, log"
                  value={perSetOf(exercise)}
                  onChange={(e) => saveExercise(withPerSet(exercise, e.target.value))}
                >
                  {perSetChoices(unit).map((choice) => (
                    <NativeSelectOption key={choice.value} value={choice.value}>
                      {choice.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              {exercise.track !== 'sets' && (
                <EasierInput easier={exercise.easier} onSave={(easier) => saveExercise({ ...exercise, easier })} />
              )}
              {exercise.track !== 'sets' && (
                <SettingInputs setting={exercise.setting} onSave={(setting) => saveExercise({ ...exercise, setting })} />
              )}
              <ExerciseActivityFields setting={training.of(exercise.id)} options={training.options} onSave={training.save} />
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {exercise.track === 'weighted' && (
                  <Toggle
                    label={`${unit} added to body weight`}
                    checked={exercise.bodyweight}
                    onChange={(bodyweight) => saveExercise({ ...exercise, bodyweight })}
                  />
                )}
                <Toggle
                  label="Own effort (RPE)"
                  checked={exercise.ownEffort}
                  onChange={(ownEffort) => saveExercise({ ...exercise, ownEffort })}
                />
              </div>
            </fieldset>
          ))}
        </CardContent>
        <CardFooter className="border-t bg-muted/50 py-3">
          <AddForm
            label="New exercise"
            buttonLabel="Add exercise"
            onAdd={(name) => saveAndReload(api.post('/api/exercises', { name, groupIds: [] }))}
          />
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Muscle groups</h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {loaded && groups.length === 0 && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">
                No muscle groups yet. The 12 standard ones: {starterGroups.join(', ')}.
              </p>
              <Button variant="outline" className="h-11" onClick={() => saveAndReload(api.post('/api/setup/starter', { groups: true }))}>
                <Plus /> Add the 12 standard groups
              </Button>
            </div>
          )}
          <ul aria-label="Muscle groups" className="flex flex-col gap-2">
            {groups.map((group) => (
              <li key={group.id} className="flex items-center gap-2">
                <NameInput label="Muscle group name" name={group.name} onSave={(name) => saveGroup({ ...group, name })} />
                <ConfirmButton
                  icon={<Trash2 />}
                  buttonLabel={`Delete ${group.name}`}
                  title={`Delete "${group.name}"?`}
                  description="It is removed from all exercises. Logged sets stay."
                  actionLabel="Delete"
                  destructive
                  onConfirm={() => saveAndReload(api.delete(`/api/groups/${group.id}`))}
                />
              </li>
            ))}
          </ul>
        </CardContent>
        <CardFooter className="border-t bg-muted/50 py-3">
          <AddForm
            label="New muscle group"
            buttonLabel="Add muscle group"
            onAdd={(name) => saveAndReload(api.post('/api/groups', { name }))}
          />
        </CardFooter>
      </Card>

      <LibrarySheet
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        have={exercises.map((exercise) => exercise.name)}
        onAdded={reload}
      />

      {archived.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold">Archive</h2>
            <CardDescription>Not in the plan or pickers; their logged sets still count in the history.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul aria-label="Archived exercises" className="flex flex-col gap-1">
              {archived.map((exercise) => (
                <li key={exercise.id} className="flex items-center gap-2">
                  <span className="flex-1 text-muted-foreground">{exercise.name}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Restore ${exercise.name}`}
                    onClick={() => saveExercise({ ...exercise, archived: false })}
                  >
                    <ArchiveRestore /> Restore
                  </Button>
                  <ConfirmButton
                    icon={<Trash2 />}
                    buttonLabel={`Delete ${exercise.name}`}
                    title={`Delete "${exercise.name}" for good?`}
                    description="Its logged sets are deleted too. This cannot be undone."
                    actionLabel="Delete"
                    destructive
                    onConfirm={() => saveAndReload(api.delete(`/api/exercises/${exercise.id}`))}
                  />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

/** A checkbox that looks like a pill; filled when ticked. */
function GroupChip(props: { name: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[13px] transition-colors select-none has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      <input type="checkbox" className="sr-only" checked={props.checked} onChange={props.onChange} />
      {props.name}
    </label>
  )
}

/** A small switch with its label, saved right away. */
function Toggle(props: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Switch id={id} size="sm" checked={props.checked} onCheckedChange={props.onChange} />
      <label htmlFor={id}>{props.label}</label>
    </div>
  )
}

/** Copies an exercise under a new name (asked for first): same groups and settings, no plan entries or logged sets. */
function CopyButton(props: { name: string; onCopy: (name: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (await props.onCopy(name.trim())) setOpen(false)
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) setName(`${props.name} (copy)`)
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Copy ${props.name}`}>
          <Copy />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={submit} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>Copy "{props.name}"</AlertDialogTitle>
            <AlertDialogDescription>
              A new exercise with the same muscle groups and settings. Its plan entries and logged sets stay with the
              original.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            aria-label="Name of the copy"
            value={name}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <Button type="submit" disabled={!name.trim()}>
              <Copy /> Copy
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** An icon button that asks before it acts. */
function ConfirmButton(props: {
  icon: React.ReactNode
  buttonLabel: string
  title: string
  description: string
  actionLabel: string
  destructive?: boolean
  onConfirm: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={props.buttonLabel}>
          {props.icon}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={props.destructive ? 'destructive' : 'default'} onClick={props.onConfirm}>
            {props.actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** A name that is saved when the field loses focus, and put back if saving is refused. */
function NameInput(props: { label: string; name: string; onSave: (name: string) => Promise<boolean> }) {
  const [value, setValue] = useState(props.name)

  async function save() {
    if (value !== props.name && !(await props.onSave(value))) setValue(props.name)
  }

  return (
    <Input
      aria-label={props.label}
      className="-ml-2.5 flex-1 border-transparent bg-transparent font-medium shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
    />
  )
}

/**
 * The easier variation each set ends with (pistols, then box pistols): Today then asks for its reps too, as "4 + 4".
 * Saved when the field is left; empty is none.
 */
function EasierInput(props: { easier: string | null; onSave: (easier: string | null) => Promise<boolean> }) {
  const [value, setValue] = useState(props.easier ?? '')

  async function save() {
    const easier = value.trim() || null
    if (easier === props.easier) return setValue(easier ?? '')
    if (!(await props.onSave(easier))) setValue(props.easier ?? '')
  }

  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">then easier</span>
      <Input
        aria-label="Easier variation"
        placeholder="optional, e.g. Box pistols"
        className="h-8 flex-1 text-sm"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
      />
    </label>
  )
}

/** A field plus button that adds something by name; the field is emptied once it was added. */
function AddForm(props: { label: string; buttonLabel: string; onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (await props.onAdd(name)) setName('')
  }

  return (
    <form className="flex w-full gap-2" onSubmit={submit}>
      <Input
        aria-label={props.label}
        placeholder={props.label}
        className="flex-1 bg-background"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <Button type="submit" variant="outline">
        <Plus /> {props.buttonLabel}
      </Button>
    </form>
  )
}
