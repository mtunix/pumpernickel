import { useEffect, useId, useRef, useState } from 'react'
import { Archive, ArchiveRestore, CircleAlert, Copy, Info, Library, Plus, Trash2 } from 'lucide-react'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { exercisesTabNames, type ExercisesTab } from '../../app/router.ts'
import { api } from '../../common/api.ts'
import { focusAfter, useFocusWhenRowGoes } from '../../common/focus.ts'
import { useInTurn } from '../../common/in-turn.ts'
import { usePageData, type PageData } from '../../common/page-data.ts'
import { useBusy } from '../../common/use-busy.ts'
import { useDraft } from '../../common/use-draft.ts'
import { ExerciseActivityFields, useTrainingActivities } from './ExerciseActivityFields.tsx'
import { BandsCard } from './BandsCard.tsx'
import { ExerciseInfo } from './ExerciseInfo.tsx'
import { GymsCard } from './GymsCard.tsx'
import { ExerciseEquipment, UnsaidEquipment } from './ExerciseEquipment.tsx'
import { KitCard } from './KitCard.tsx'
import { isNamedAsLibrary, libraryName } from './library.ts'
import { libraryMuscles, type Muscles, tapGroup } from './muscles.ts'
import { SettingInputs } from '../SettingInputs.tsx'
import { notesSets } from '../sets.ts'
import { LibrarySheet } from '../../setup/LibrarySheet.tsx'
import { exerciseNameProblem, maxExerciseName } from '../../../shared/training/rules.ts'
import { isRestSeconds, restLimits } from '../../../shared/training/rest.ts'
import { neededOnceLinked } from '../../../shared/training/starter/exercises.ts'
import { localStarter } from '../../../shared/training/starter/localized.ts'
import { librarySuggestions } from '../../../shared/training/starter/match.ts'
import { getLocale, type Messages, useT } from '../../i18n/index.ts'
import type { Exercise, Group } from '../types.ts'
import { useUnits, weightUnit } from '../../common/units.ts'

// What Today asks for per set, as one choice: track (kg, bands or both with the number), for the tracked ones what the
// number counts, and for held ones whether the reps done in that time are counted too (side plank hip dips).
const perSetChoices = (unit: string, t: Messages['exercises']['perSet']) => [
  { value: 'sets', label: t.sets },
  { value: 'amount reps', label: t.reps },
  { value: 'amount seconds', label: t.seconds },
  { value: 'amount seconds reps', label: t.secondsReps },
  { value: 'weighted reps', label: t.weightedReps(unit) },
  { value: 'weighted seconds', label: t.weightedSeconds(unit) },
  { value: 'weighted seconds reps', label: t.weightedSecondsReps(unit) },
  { value: 'bands reps', label: t.bandsReps },
  { value: 'bands seconds', label: t.bandsSeconds },
  { value: 'bands seconds reps', label: t.bandsSecondsReps },
  { value: 'weighted_bands reps', label: t.weightedBandsReps(unit) },
  { value: 'weighted_bands seconds', label: t.weightedBandsSeconds(unit) },
  { value: 'weighted_bands seconds reps', label: t.weightedBandsSecondsReps(unit) },
  { value: 'climbs', label: t.climbs },
]
const perSetOf = (exercise: Exercise) =>
  !notesSets(exercise.track) ? exercise.track : `${exercise.track} ${exercise.measure}${exercise.measure === 'seconds' && exercise.countsReps ? ' reps' : ''}`

function withPerSet(exercise: Exercise, choice: string): Exercise {
  const [track, measure = exercise.measure, reps] = choice.split(' ') as [Exercise['track'], Exercise['measure']?, string?]
  return { ...exercise, track, measure, countsReps: !notesSets(track) ? exercise.countsReps : reps === 'reps' }
}

/**
 * More → Exercises: tabs for the exercises (with the muscle groups and the archive), your bands, your gyms and the
 * equipment you have. The tab is `tab` with `onTabChange` (the app keeps it in the URL), else its own. addGym: Gyms opens
 * with the form for one, if there is none yet.
 */
export function ExercisesPage(props: { tab?: ExercisesTab; onTabChange?: (tab: ExercisesTab) => void; addGym?: boolean }) {
  const t = useT().exercises.tabs
  const [ownTab, setOwnTab] = useState<ExercisesTab>('exercises')
  const setTab = props.onTabChange ?? setOwnTab
  return (
    <Tabs
      value={props.tab ?? ownTab}
      onValueChange={(value) => {
        const next = exercisesTabNames.find((name) => name === value)
        if (next) setTab(next)
      }}
    >
      <TabsList className="w-full">
        {exercisesTabNames.map((name) => (
          <TabsTrigger key={name} value={name}>
            {t[name]}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="exercises">
        <ExercisesTab />
      </TabsContent>
      <TabsContent value="bands">
        <BandsCard />
      </TabsContent>
      <TabsContent value="gyms">
        <GymsCard add={props.addGym} />
      </TabsContent>
      <TabsContent value="equipment">
        <KitCard />
      </TabsContent>
    </Tabs>
  )
}

/** The exercises, the muscle groups and the archived exercises. */
function ExercisesTab() {
  const all = useT()
  const t = all.exercises
  const unit = weightUnit(useUnits())
  const [groups, setGroups] = useState<Group[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')
  const [libraryOpen, setLibraryOpen] = useState(false)
  const addFromLibrary = useRef<HTMLButtonElement>(null)
  const exerciseList = useRef<HTMLDivElement>(null)
  const groupList = useRef<HTMLUListElement>(null)
  const archive = useRef<HTMLUListElement>(null)
  const addStandardGroups = useRef<HTMLButtonElement>(null)
  const exerciseGoes = useFocusWhenRowGoes(exerciseList, () => addFromLibrary.current)
  const groupGoes = useFocusWhenRowGoes(groupList, () => addStandardGroups.current)
  const archivedGoes = useFocusWhenRowGoes(archive, () => addFromLibrary.current)
  const [adding, runAdding] = useBusy() // the standard muscle groups
  const inTurn = useInTurn()
  const training = useTrainingActivities(setError)

  const groupsRead = usePageData<Group[]>('/api/groups')
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const loaded = groupsRead.data !== undefined && exercisesRead.data !== undefined // their empty states may show
  // Changed here at once, before the server has it (so a quick second tick builds on the first).
  useEffect(() => {
    if (groupsRead.data) setGroups(groupsRead.data)
  }, [groupsRead.data])
  useEffect(() => {
    if (exercisesRead.data) setExercises(exercisesRead.data)
  }, [exercisesRead.data])

  function reload() {
    groupsRead.reload()
    exercisesRead.reload()
    training.reload()
  }

  /**
   * Sends a change that is already shown, through the list's save (no read answered before it then replaces it). If
   * the server refuses it, says why, takes it back (refused) and shows what the server has.
   */
  async function save(request: Promise<unknown>, list: PageData<unknown> = exercisesRead, refused = () => {}) {
    let refusal = ''
    const saved = await list.save(
      request.catch((e: Error) => {
        refusal = e.message
        throw e
      }),
      { reload: false },
    )
    setError(refusal)
    if (saved) return true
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

  /**
   * Sends what differs from the list shown and the fields a change always needs. The rest stays as the server has it,
   * so a change made from an older list (saved on the phone, changed elsewhere since) doesn't take it back.
   */
  function saveExercise(changed: Exercise) {
    const { name, groupIds, secondaryGroupIds, measure, archived, track, countsReps } = changed
    const before = exercises.find((exercise) => exercise.id === changed.id)
    const change = Object.fromEntries(Object.entries(changed).filter(([field, value]) => value !== before?.[field as keyof Exercise]))
    // What a set logs is one choice (withPerSet): all of its fields go together.
    const perSet = before && perSetOf(changed) !== perSetOf(before) ? { track, countsReps } : {}
    // So are its groups and which of them help. The groups alone (another change) leave the latter as the server has it.
    const muscles = before && (groupIds !== before.groupIds || secondaryGroupIds !== before.secondaryGroupIds) ? { secondaryGroupIds } : {}
    // Show the change right away, so a quick second tick builds on the first.
    setExercises((list) => list.map((exercise) => (exercise.id === changed.id ? changed : exercise)))
    const request = inTurn(() => api.put(`/api/exercises/${changed.id}`, { name, groupIds, measure, archived, ...perSet, ...muscles, ...change }))
    return save(request, exercisesRead, () => setExercises((list) => list.map((exercise) => (exercise === changed && before ? before : exercise))))
  }

  function saveGroup(changed: Group) {
    const before = groups.find((group) => group.id === changed.id)
    setGroups((list) => list.map((group) => (group.id === changed.id ? changed : group)))
    const refused = () => setGroups((list) => list.map((group) => (group === changed && before ? before : group)))
    return save(api.put(`/api/groups/${changed.id}`, changed), groupsRead, refused)
  }

  const byName = [...exercises].sort((a, b) => a.name.localeCompare(b.name, getLocale(), { sensitivity: 'base' })) // A–Z
  const active = byName.filter((exercise) => !exercise.archived)
  const archived = byName.filter((exercise) => exercise.archived)
  const suggestions = librarySuggestions(byName).filter(({ exercise }) => !exercise.archived) // (an archived one's link counts)

  function link(exercise: Exercise, libraryId: string | null) {
    const linked = { libraryId, equipment: neededOnceLinked(exercise, libraryId) } // (as the server does)
    setExercises((list) => list.map((other) => (other.id === exercise.id ? { ...other, ...linked } : other)))
    return save(inTurn(() => api.put(`/api/exercises/${exercise.id}/library`, { libraryId })))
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
          <UnsaidEquipment exercises={active} onSave={(exercise, equipment) => saveExercise({ ...exercise, equipment })} />
          {loaded && active.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
          {active.map((exercise) => (
            <fieldset key={exercise.id} aria-label={exercise.name} className="flex flex-col gap-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <NameInput label={t.name} name={exercise.name} maxLength={maxExerciseName} onSave={(name) => saveExercise({ ...exercise, name })} />
                <CopyButton name={exercise.name} onCopy={(name) => saveAndReload(api.post(`/api/exercises/${exercise.id}/copy`, { name }))} />
                {exercise.used === false ? (
                  <ConfirmButton
                    icon={<Trash2 />}
                    buttonLabel={t.deleteName(exercise.name)}
                    title={t.deleteTitle(exercise.name)}
                    description={t.deleteText(!!exercise.libraryId)}
                    actionLabel={all.common.delete}
                    destructive
                    goes={exercise.id}
                    onConfirm={() => {
                      exerciseGoes(exercise.id)
                      void saveAndReload(api.delete(`/api/exercises/${exercise.id}?unused=1`))
                    }}
                  />
                ) : (
                  <ConfirmButton
                    icon={<Archive />}
                    buttonLabel={all.common.archive}
                    title={t.archiveTitle(exercise.name)}
                    description={t.archiveText}
                    actionLabel={all.common.archive}
                    goes={exercise.id}
                    onConfirm={() => {
                      exerciseGoes(exercise.id)
                      void saveExercise({ ...exercise, archived: true })
                    }}
                  />
                )}
              </div>
              <LibraryLink exercise={exercise} onUnlink={() => link(exercise, null)} have={exercises} onAdded={reload} />
              <GroupChips exercise={exercise} groups={groups} onSave={(muscles) => saveExercise({ ...exercise, ...muscles })} />
              <ExerciseEquipment exercise={exercise} onSave={(equipment) => saveExercise({ ...exercise, equipment })} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {t.perSet.label}
                <NativeSelect
                  size="sm"
                  aria-label={t.perSet.label}
                  value={perSetOf(exercise)}
                  onChange={(e) => saveExercise(withPerSet(exercise, e.target.value))}
                >
                  {perSetChoices(unit, t.perSet).map((choice) => (
                    <NativeSelectOption key={choice.value} value={choice.value}>
                      {choice.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              {notesSets(exercise.track) && <EasierInput easier={exercise.easier} onSave={(easier) => saveExercise({ ...exercise, easier })} />}
              {notesSets(exercise.track) && <SettingInputs setting={exercise.setting} onSave={(setting) => saveExercise({ ...exercise, setting })} />}
              <RestInput rest={exercise.restSeconds ?? null} onSave={(restSeconds) => saveExercise({ ...exercise, restSeconds })} />
              <ExerciseActivityFields setting={training.of(exercise.id)} options={training.options} onSave={training.save} />
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {(exercise.track === 'weighted' || exercise.track === 'weighted_bands') && (
                  <Toggle label={t.bodyweight(unit)} checked={exercise.bodyweight} onChange={(bodyweight) => saveExercise({ ...exercise, bodyweight })} />
                )}
                {exercise.track === 'bands' && (
                  <Toggle label={t.assisted} checked={!!exercise.assisted} onChange={(assisted) => saveExercise({ ...exercise, assisted })} />
                )}
                <Toggle label={t.ownEffort} checked={exercise.ownEffort} onChange={(ownEffort) => saveExercise({ ...exercise, ownEffort })} />
              </div>
            </fieldset>
          ))}
        </CardContent>
        <CardFooter className="border-t bg-muted/50 py-3">
          <AddForm
            label={t.newExercise}
            buttonLabel={t.addExercise}
            maxLength={maxExerciseName}
            onAdd={(name) => saveAndReload(api.post('/api/exercises', { name, groupIds: [] }))}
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
                  buttonLabel={t.deleteName(group.name)}
                  title={t.groups.deleteTitle(group.name)}
                  description={t.groups.deleteText}
                  actionLabel={all.common.delete}
                  destructive
                  goes={group.id}
                  onConfirm={() => {
                    groupGoes(group.id)
                    void saveAndReload(api.delete(`/api/groups/${group.id}`))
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
                      void saveExercise({ ...exercise, archived: false })
                    }}
                  >
                    <ArchiveRestore /> {t.archive.restore}
                  </Button>
                  <ConfirmButton
                    icon={<Trash2 />}
                    buttonLabel={t.deleteName(exercise.name)}
                    title={t.archive.deleteTitle(exercise.name)}
                    description={t.archive.deleteText}
                    actionLabel={all.common.delete}
                    destructive
                    onConfirm={() => {
                      archivedGoes(exercise.id)
                      void saveAndReload(api.delete(`/api/exercises/${exercise.id}`))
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

/**
 * Your exercises that look like library ones, folded away, each with a Link. Linking takes it off the list, and the
 * focus goes on: to the next Link, after the last one to the summary, and with none left to `next`.
 */
function Suggestions(props: {
  suggestions: { exercise: Exercise; libraryId: string }[]
  onLink: (exercise: Exercise, libraryId: string) => void
  next: React.RefObject<HTMLElement | null>
}) {
  const { exercises: t, setup } = useT()
  const summary = useRef<HTMLElement>(null)
  const links = useRef(new Map<number, HTMLButtonElement>())

  function link({ exercise, libraryId }: { exercise: Exercise; libraryId: string }) {
    const after = props.suggestions.slice(props.suggestions.findIndex((other) => other.exercise.id === exercise.id) + 1)
    focusAfter(
      () => props.onLink(exercise, libraryId), // the list without it (and without another like it)
      () => after.map((other) => links.current.get(other.exercise.id)).find(Boolean) ?? summary.current ?? props.next.current,
    )
  }

  return (
    <details className="text-sm text-muted-foreground">
      <summary ref={summary} className="cursor-pointer font-medium text-foreground">
        {t.library.found(props.suggestions.length)}
      </summary>
      <p className="mt-2">{t.library.foundText}</p>
      <ul aria-label={t.library.list} className="mt-2 divide-y rounded-lg border">
        {props.suggestions.map((suggestion) => {
          const { id, name } = suggestion.exercise
          const called = libraryName(suggestion.libraryId)!
          return (
            <li key={id} className="flex items-center gap-2 px-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-foreground">{name}</span>
                <span className="text-xs">{t.library.in(called)}</span>
              </span>
              <Button
                ref={(button) => {
                  if (button) links.current.set(id, button)
                  else links.current.delete(id)
                }}
                variant="outline"
                size="sm"
                aria-label={setup.library.linkName(name, called)}
                onClick={() => link(suggestion)}
              >
                {setup.library.link}
              </Button>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

/**
 * How a linked exercise is done (ExerciseInfo); and the library exercise it is linked to under another name, with the way
 * to undo a link made by mistake. Not that for one called as in the library, in any language: a German sees no
 * "Kniebeuge" under a "Back squat".
 */
function LibraryLink(props: { exercise: Exercise; onUnlink: () => void; have: Exercise[]; onAdded: () => void }) {
  const { info, library: t } = useT().exercises
  const [infoOpen, setInfoOpen] = useState(false)
  const { libraryId } = props.exercise
  const name = libraryName(libraryId)
  if (!name) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
      <Button variant="ghost" size="sm" className="-ml-2" aria-label={`${info.open}: ${props.exercise.name}`} onClick={() => setInfoOpen(true)}>
        <Info /> {info.open}
      </Button>
      {!isNamedAsLibrary(libraryId!, props.exercise.name) && (
        <span className="flex items-center gap-1">
          {t.in(name)}
          <Button variant="ghost" size="sm" aria-label={t.unlinkName(props.exercise.name, name)} onClick={props.onUnlink}>
            {t.unlink}
          </Button>
        </span>
      )}
      <ExerciseInfo libraryId={libraryId!} name={props.exercise.name} have={props.have} onAdded={props.onAdded} open={infoOpen} onOpenChange={setInfoOpen} />
    </div>
  )
}

/**
 * The muscle groups an exercise trains, each tapped to a main one, one that helps, and off (muscles.ts); under them why
 * a tap changed nothing, and the library's muscles for one linked to it that has others.
 */
function GroupChips(props: { exercise: Exercise; groups: Group[]; onSave: (muscles: Muscles) => void }) {
  const t = useT().exercises.muscles
  const [kept, setKept] = useState('') // the only main group, tapped while others help
  const chips = useRef<HTMLDivElement>(null)
  const { exercise, groups } = props
  const library = libraryMuscles(exercise, groups)
  const names = (ids: number[]) =>
    groups
      .filter(({ id }) => ids.includes(id))
      .map((group) => group.name)
      .join(', ')

  function tap(group: Group) {
    const muscles = tapGroup(exercise, group.id)
    setKept(muscles ? '' : group.name)
    if (muscles) props.onSave(muscles)
  }

  return (
    <>
      <div ref={chips} className="flex flex-wrap gap-1">
        {groups.map((group) => (
          <GroupChip
            key={group.id}
            name={group.name}
            checked={exercise.groupIds.includes(group.id)}
            helps={!!exercise.secondaryGroupIds?.includes(group.id)}
            onChange={() => tap(group)}
          />
        ))}
      </div>
      {kept && (
        <p role="status" className="text-xs text-muted-foreground">
          {t.onlyMain(kept)}
        </p>
      )}
      {library && (
        <div className="flex flex-col items-start text-xs text-muted-foreground">
          <p>{t.library(names(library.primary), names(library.secondary))}</p>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2.5"
            aria-label={t.useLibraryName(exercise.name)}
            onClick={() => {
              setKept('')
              props.onSave(library.muscles)
              chips.current?.querySelector('input')?.focus() // (this button goes)
            }}
          >
            {t.useLibrary}
          </Button>
        </div>
      )}
    </>
  )
}

/** A checkbox that looks like a pill: filled for a main muscle, outlined (and half ticked) for one that helps. */
function GroupChip(props: { name: string; checked: boolean; helps: boolean; onChange: () => void }) {
  const t = useT().exercises.muscles
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (input.current) input.current.indeterminate = props.helps // (no attribute has it, and each click clears it)
  })
  return (
    <label
      className={cn(
        'cursor-pointer rounded-full border px-2.5 py-0.5 text-[13px] transition-colors select-none has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        props.checked && (props.helps ? 'border-primary bg-primary/15' : 'border-primary bg-primary text-primary-foreground'),
      )}
    >
      <input ref={input} type="checkbox" className="sr-only" checked={props.checked} onChange={props.onChange} />
      {props.name}
      {props.helps && <span className="sr-only">{t.helps}</span>}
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

/** The name a copy is offered, "Dips (copy)": of a long name as much as fits with "(copy)". */
function copyNameOf(name: string, copyOf: (name: string) => string) {
  const over = copyOf(name).length - maxExerciseName
  return copyOf(over > 0 ? name.slice(0, -over).trimEnd() : name)
}

/** Copies an exercise under a new name (asked for first): same groups and settings, no plan entries or logged sets. */
function CopyButton(props: { name: string; onCopy: (name: string) => Promise<boolean> }) {
  const all = useT()
  const t = all.exercises.copy
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, run] = useBusy()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => {
      if (await props.onCopy(name.trim())) setOpen(false)
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) setName(copyNameOf(props.name, t.name))
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t.button(props.name)}>
          <Copy />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={submit} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{t.title(props.name)}</AlertDialogTitle>
            <AlertDialogDescription>{t.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            aria-label={t.nameLabel}
            value={name}
            maxLength={maxExerciseName}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{all.common.cancel}</AlertDialogCancel>
            <Button type="submit" disabled={busy || !!exerciseNameProblem(name)}>
              <Copy /> {t.copy}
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
  goes?: number // the id of the row that goes with it, unless another of its buttons has it (useFocusWhenRowGoes)
  onConfirm: () => void
}) {
  const t = useT()
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={props.buttonLabel} data-goes={props.goes}>
          {props.icon}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction variant={props.destructive ? 'destructive' : 'default'} onClick={props.onConfirm}>
            {props.actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** A name, saved when its field is left. */
function NameInput(props: { label: string; name: string; maxLength?: number; onSave: (name: string) => Promise<boolean> }) {
  const { field } = useDraft({ name: props.name }, ({ name }) => props.onSave(name))
  return (
    <Input
      aria-label={props.label}
      className="-ml-2.5 flex-1 border-transparent bg-transparent font-medium shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent"
      maxLength={props.maxLength}
      {...field('name')}
    />
  )
}

/**
 * The easier variation each set ends with (pistols, then box pistols): Today then asks for its reps too, as "4 + 4".
 * Saved when the field is left; empty is none.
 */
function EasierInput(props: { easier: string | null; onSave: (easier: string | null) => Promise<boolean> }) {
  const t = useT().exercises.easier
  const { field } = useDraft({ easier: props.easier ?? '' }, ({ easier }) => props.onSave(easier || null), {
    tidy: ({ easier }) => ({ easier: easier.trim() }),
  })
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">{t.then}</span>
      <Input aria-label={t.label} placeholder={t.placeholder} className="h-8 flex-1 text-sm" {...field('easier')} />
    </label>
  )
}

/** How long the rest timer runs after a set, in seconds; empty: as planned. Saved when the field is left, if it is a rest. */
function RestInput(props: { rest: number | null; onSave: (rest: number | null) => Promise<boolean> }) {
  const t = useT().exercises.rest
  const seconds = (text: string) => (text.trim() === '' ? null : Number(text))
  const isRest = (rest: number | null) => rest === null || isRestSeconds(rest)
  const { values, field } = useDraft({ rest: String(props.rest ?? '') }, ({ rest }) => props.onSave(seconds(rest)), {
    valid: ({ rest }) => isRest(seconds(rest)),
    tidy: ({ rest }) => ({ rest: String(seconds(rest) ?? '') }),
  })
  const ok = isRest(seconds(values.rest))
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">{t.label}</span>
      <Input
        aria-label={t.seconds}
        inputMode="numeric"
        placeholder={t.placeholder}
        className="h-8 w-40 text-sm text-foreground tabular-nums"
        aria-invalid={!ok}
        {...field('rest')}
      />
      s{!ok && <span className="text-destructive">{t.limits(restLimits.min, restLimits.max)}</span>}
    </label>
  )
}

/** A field plus button that adds something by name; the field is emptied once it was added. */
function AddForm(props: { label: string; buttonLabel: string; maxLength?: number; onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [busy, run] = useBusy()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => {
      if (await props.onAdd(name)) setName('')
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
