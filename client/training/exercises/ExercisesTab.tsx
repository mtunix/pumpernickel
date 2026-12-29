// More → Exercises, the tab Exercises: your exercises (ExerciseCard.tsx), the muscle groups and the archive.
import { useEffect, useRef, useState } from 'react'
import { ArchiveRestore, CircleAlert, Library, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '../../common/api.ts'
import { useFocusWhenRowGoes } from '../../common/focus.ts'
import { useChangesInTurn } from '../../common/in-turn.ts'
import { usePageData, type PageData } from '../../common/page-data.ts'
import { useUnits, weightUnit } from '../../common/units.ts'
import { useBusy } from '../../common/use-busy.ts'
import { getLocale, useT } from '../../i18n/index.ts'
import { LibrarySheet } from '../../setup/LibrarySheet.tsx'
import { maxExerciseName } from '../../../shared/training/rules.ts'
import { neededOnceLinked } from '../../../shared/training/starter/exercises.ts'
import { localStarter } from '../../../shared/training/starter/localized.ts'
import { librarySuggestions } from '../../../shared/training/starter/match.ts'
import type { Exercise, Group } from '../types.ts'
import { ConfirmButton, NameInput } from './exercise-fields.tsx'
import { ExerciseActivityFields, useTrainingActivities } from './ExerciseActivityFields.tsx'
import { ExerciseCard } from './ExerciseCard.tsx'
import { UnsaidEquipment } from './ExerciseEquipment.tsx'
import { Suggestions } from './LibraryLinks.tsx'
import { changeExercise } from './yours.ts'

const exerciseUrl = (id: number) => `/api/exercises/${id}`
const groupUrl = (id: number) => `/api/groups/${id}`

/** The exercises, the muscle groups and the archived exercises. */
export function ExercisesTab() {
  const all = useT()
  const t = all.exercises
  const unit = weightUnit(useUnits())
  const [groups, setGroups] = useState<Group[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [opened, setOpened] = useState<number[]>([]) // the exercises whose settings show
  const addFromLibrary = useRef<HTMLButtonElement>(null)
  const exerciseList = useRef<HTMLDivElement>(null)
  const groupList = useRef<HTMLUListElement>(null)
  const archive = useRef<HTMLUListElement>(null)
  const addStandardGroups = useRef<HTMLButtonElement>(null)
  const exerciseGoes = useFocusWhenRowGoes(exerciseList, () => addFromLibrary.current)
  const groupGoes = useFocusWhenRowGoes(groupList, () => addStandardGroups.current)
  const archivedGoes = useFocusWhenRowGoes(archive, () => addFromLibrary.current)
  const [adding, runAdding] = useBusy() // the standard muscle groups
  const { change: changeInTurn, remove } = useChangesInTurn()
  const training = useTrainingActivities(setError, changeInTurn)

  const groupsRead = usePageData<Group[]>('/api/groups')
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const loaded = groupsRead.data !== undefined && exercisesRead.data !== undefined // their empty states may show
  const taken = useRef<Exercise[]>([]) // the exercises as the server has them, without the changes still on their way
  // Changed here at once, before the server has it (so a quick second tick builds on the first).
  useEffect(() => {
    if (groupsRead.data) setGroups(groupsRead.data)
  }, [groupsRead.data])
  useEffect(() => {
    if (!exercisesRead.data) return
    setExercises(exercisesRead.data)
    taken.current = exercisesRead.data
  }, [exercisesRead.data])

  function reload() {
    groupsRead.reload()
    exercisesRead.reload()
    training.reload()
  }

  /**
   * Sends a change that is already shown, through the list's save (no read answered before it then replaces it). If
   * the server refuses it, says why, takes it back (refused) and shows what the server has. Why stays until the person
   * changes something next, not only until another change goes through.
   */
  async function save(request: Promise<unknown>, list: PageData<unknown> = exercisesRead, refused = () => {}) {
    setError('')
    let refusal = ''
    const saved = await list.save(
      request.catch((e: Error) => {
        refusal = e.message
        throw e
      }),
      { reload: false },
    )
    if (saved) return true
    setError(refusal)
    refused()
    reload()
    return false
  }

  /** Sends an addition or deletion, then shows the result. */
  async function saveAndReload(request: Promise<unknown>) {
    const saved = await save(request)
    if (saved) reload()
    return saved
  }

  /** Adds an exercise and opens it, to say what else is to say of it. */
  const add = (request: Promise<Exercise>) => saveAndReload(request.then(({ id }) => setOpened((ids) => [...ids, id])))

  const toggle = (id: number) => setOpened((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]))

  /** Sends a change of an exercise after the ones before it, with the exercise as those left it: a refused name isn't sent again. */
  const sendExercise = (exercise: Exercise, send: (exercise: Exercise) => Promise<Exercise>) =>
    changeInTurn(exerciseUrl(exercise.id), async () => {
      const saved = await send(taken.current.find(({ id }) => id === exercise.id) ?? exercise)
      taken.current = taken.current.map((other) => (other.id === saved.id ? saved : other))
    })

  /** Shows a change of an exercise at once, so a quick second tap builds on the first, and sends it. */
  function saveExercise(exercise: Exercise, change: Partial<Exercise>) {
    const shown = { ...exercise, ...change }
    setExercises((list) => list.map((other) => (other.id === exercise.id ? shown : other)))
    const refused = () => setExercises((list) => list.map((other) => (other === shown ? exercise : other)))
    return save(
      sendExercise(exercise, (now) => changeExercise(now, change)),
      exercisesRead,
      refused,
    )
  }

  function saveGroup(changed: Group) {
    const before = groups.find((group) => group.id === changed.id)
    setGroups((list) => list.map((group) => (group.id === changed.id ? changed : group)))
    const refused = () => setGroups((list) => list.map((group) => (group === changed && before ? before : group)))
    const url = groupUrl(changed.id)
    return save(
      changeInTurn(url, () => api.put(url, changed)),
      groupsRead,
      refused,
    )
  }

  const byName = [...exercises].sort((a, b) => a.name.localeCompare(b.name, getLocale(), { sensitivity: 'base' })) // A–Z
  const active = byName.filter((exercise) => !exercise.archived)
  const archived = byName.filter((exercise) => exercise.archived)
  const suggestions = librarySuggestions(byName).filter(({ exercise }) => !exercise.archived) // (an archived one's link counts)

  function link(exercise: Exercise, libraryId: string | null) {
    const linked = { libraryId, equipment: neededOnceLinked(exercise, libraryId) } // (as the server does)
    setExercises((list) => list.map((other) => (other.id === exercise.id ? { ...other, ...linked } : other)))
    return save(sendExercise(exercise, ({ id }) => api.put(`${exerciseUrl(id)}/library`, { libraryId })))
  }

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
          <h2 className="font-heading text-base font-semibold">{t.title}</h2>
          <CardDescription className="col-span-2">{t.description}</CardDescription>
          <CardAction className="row-span-1">
            <Button ref={addFromLibrary} variant="outline" size="sm" onClick={() => setLibraryOpen(true)}>
              <Library /> {t.addFromLibrary}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent ref={exerciseList} className="flex flex-col gap-3">
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">{t.howTitle}</summary>
            <p className="mt-2">{t.how(unit)}</p>
          </details>
          {suggestions.length > 0 && <Suggestions suggestions={suggestions} onLink={link} next={addFromLibrary} />}
          <UnsaidEquipment exercises={active} onSave={(exercise, equipment) => saveExercise(exercise, { equipment })} />
          {loaded && active.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
          {active.length > 0 && (
            <div className="divide-y rounded-lg border">
              {active.map((exercise) => (
                <ExerciseCard
                  key={exercise.id}
                  exercise={exercise}
                  have={exercises}
                  groups={groups}
                  open={opened.includes(exercise.id)}
                  onToggle={() => toggle(exercise.id)}
                  activityFields={<ExerciseActivityFields setting={training.of(exercise.id)} options={training.options} onSave={training.save} />}
                  onSave={(change) => saveExercise(exercise, change)}
                  onCopy={(name) => add(api.post<Exercise>(`/api/exercises/${exercise.id}/copy`, { name }))}
                  onArchive={() => {
                    exerciseGoes(exercise.id)
                    void saveExercise(exercise, { archived: true })
                  }}
                  onDelete={() => {
                    exerciseGoes(exercise.id)
                    void saveAndReload(remove(exerciseUrl(exercise.id), '?unused=1'))
                  }}
                  onUnlink={() => link(exercise, null)}
                  onAdded={reload}
                />
              ))}
            </div>
          )}
        </CardContent>
        <CardFooter className="border-t bg-muted/50 py-3">
          <AddForm
            label={t.newExercise}
            buttonLabel={t.addExercise}
            maxLength={maxExerciseName}
            onAdd={(name) => add(api.post<Exercise>('/api/exercises', { name, groupIds: [] }))}
          />
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{t.groups.title}</h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {loaded && groups.length === 0 && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">{t.groups.empty(localStarter().groups.join(', '))}</p>
              <Button
                ref={addStandardGroups}
                variant="outline"
                className="h-11"
                disabled={adding}
                onClick={() => runAdding(() => saveAndReload(api.post('/api/setup/starter', { groups: true })))}
              >
                <Plus /> {t.groups.addStandard}
              </Button>
            </div>
          )}
          <ul ref={groupList} aria-label={t.groups.title} className="flex flex-col gap-2">
            {groups.map((group) => (
              <li key={group.id} className="flex items-center gap-2">
                <NameInput label={t.groups.name} name={group.name} onSave={(name) => saveGroup({ ...group, name })} />
                <ConfirmButton
                  icon={<Trash2 />}
                  label={t.deleteName(group.name)}
                  title={t.groups.deleteTitle(group.name)}
                  text={t.groups.deleteText}
                  confirm={all.common.delete}
                  destructive
                  goes={group.id}
                  onConfirm={() => {
                    groupGoes(group.id)
                    void saveAndReload(remove(groupUrl(group.id)))
                  }}
                />
              </li>
            ))}
          </ul>
        </CardContent>
        <CardFooter className="border-t bg-muted/50 py-3">
          <AddForm label={t.groups.newGroup} buttonLabel={t.groups.addGroup} onAdd={(name) => saveAndReload(api.post('/api/groups', { name }))} />
        </CardFooter>
      </Card>

      <LibrarySheet open={libraryOpen} onOpenChange={setLibraryOpen} have={exercises} onAdded={reload} />

      {archived.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold">{t.archive.title}</h2>
            <CardDescription>{t.archive.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul ref={archive} aria-label={t.archive.list} className="flex flex-col gap-1">
              {archived.map((exercise) => (
                <li key={exercise.id} className="flex items-center gap-2">
                  <span className="flex-1 text-muted-foreground">{exercise.name}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t.archive.restoreName(exercise.name)}
                    data-goes={exercise.id}
                    onClick={() => {
                      archivedGoes(exercise.id)
                      void saveExercise(exercise, { archived: false })
                    }}
                  >
                    <ArchiveRestore /> {t.archive.restore}
                  </Button>
                  <ConfirmButton
                    icon={<Trash2 />}
                    label={t.deleteName(exercise.name)}
                    title={t.archive.deleteTitle(exercise.name)}
                    text={t.archive.deleteText}
                    confirm={all.common.delete}
                    destructive
                    onConfirm={() => {
                      archivedGoes(exercise.id)
                      void saveAndReload(remove(exerciseUrl(exercise.id)))
                    }}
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

/** A field plus button that adds something by name; the field is emptied once it was added, unless the next one is typed there already. */
function AddForm(props: { label: string; buttonLabel: string; maxLength?: number; onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [busy, run] = useBusy()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => {
      if (await props.onAdd(name)) setName((now) => (now === name ? '' : now))
    })
  }

  return (
    <form className="flex w-full gap-2" onSubmit={submit}>
      <Input
        aria-label={props.label}
        placeholder={props.label}
        className="flex-1 bg-background"
        maxLength={props.maxLength}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <Button type="submit" variant="outline" disabled={busy}>
        <Plus /> {props.buttonLabel}
      </Button>
    </form>
  )
}
