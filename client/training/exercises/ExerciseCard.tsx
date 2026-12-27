import { useState } from 'react'
import { Archive, Copy, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useOpened } from '../../common/opened.ts'
import { useBusy } from '../../common/use-busy.ts'
import { useUnits, weightUnit } from '../../common/units.ts'
import { useT } from '../../i18n/index.ts'
import { exerciseNameProblem, maxExerciseName } from '../../../shared/training/rules.ts'
import { SettingInputs } from '../SettingInputs.tsx'
import { notesSets } from '../sets.ts'
import type { Exercise, Group } from '../types.ts'
import { ConfirmButton, EasierInput, NameInput, RestInput, Toggle } from './exercise-fields.tsx'
import { ExerciseEquipment } from './ExerciseEquipment.tsx'
import { GroupChips } from './GroupChips.tsx'
import { LibraryLink } from './LibraryLinks.tsx'
import { perSetChoices, perSetOf, withPerSet } from './per-set.ts'

/** One of your exercises on Exercises, with everything about it to change in place; each change is saved by itself. */
export function ExerciseCard(props: {
  exercise: Exercise
  have: Exercise[] // all of yours, archived ones too
  groups: Group[]
  activityFields: React.ReactNode // how it counts as activity (ExerciseActivityFields), kept apart from the exercise
  onSave: (change: Partial<Exercise>) => Promise<boolean> // false: refused
  onCopy: (name: string) => Promise<boolean>
  onArchive: () => void
  onDelete: () => void // offered instead of the archive while it was never used
  onUnlink: () => void // from the library
  onAdded: () => void // a variation of it, from its info
}) {
  const { exercise, onSave } = props
  const all = useT()
  const t = all.exercises
  const unit = weightUnit(useUnits())
  return (
    <fieldset aria-label={exercise.name} className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <NameInput label={t.name} name={exercise.name} maxLength={maxExerciseName} onSave={(name) => onSave({ name })} />
        <CopyButton name={exercise.name} onCopy={props.onCopy} />
        {exercise.used === false ? (
          <ConfirmButton
            icon={<Trash2 />}
            label={t.deleteName(exercise.name)}
            title={t.deleteTitle(exercise.name)}
            text={t.deleteText(!!exercise.libraryId)}
            confirm={all.common.delete}
            destructive
            goes={exercise.id}
            onConfirm={props.onDelete}
          />
        ) : (
          <ConfirmButton
            icon={<Archive />}
            label={all.common.archive}
            title={t.archiveTitle(exercise.name)}
            text={t.archiveText}
            confirm={all.common.archive}
            goes={exercise.id}
            onConfirm={props.onArchive}
          />
        )}
      </div>
      <LibraryLink exercise={exercise} onUnlink={props.onUnlink} have={props.have} onAdded={props.onAdded} />
      <GroupChips exercise={exercise} groups={props.groups} onSave={onSave} />
      <ExerciseEquipment exercise={exercise} onSave={(equipment) => onSave({ equipment })} />
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        {t.perSet.label}
        <NativeSelect size="sm" aria-label={t.perSet.label} value={perSetOf(exercise)} onChange={(e) => onSave(withPerSet(exercise, e.target.value))}>
          {perSetChoices(unit, t.perSet).map((choice) => (
            <NativeSelectOption key={choice.value} value={choice.value}>
              {choice.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {notesSets(exercise.track) && <EasierInput easier={exercise.easier} onSave={(easier) => onSave({ easier })} />}
      {notesSets(exercise.track) && <SettingInputs setting={exercise.setting} onSave={(setting) => onSave({ setting })} />}
      <RestInput rest={exercise.restSeconds ?? null} onSave={(restSeconds) => onSave({ restSeconds })} />
      {props.activityFields}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {(exercise.track === 'weighted' || exercise.track === 'weighted_bands') && (
          <Toggle label={t.bodyweight(unit)} checked={exercise.bodyweight} onChange={(bodyweight) => onSave({ bodyweight })} />
        )}
        {exercise.track === 'bands' && <Toggle label={t.assisted} checked={!!exercise.assisted} onChange={(assisted) => onSave({ assisted })} />}
        <Toggle label={t.ownEffort} checked={exercise.ownEffort} onChange={(ownEffort) => onSave({ ownEffort })} />
      </div>
    </fieldset>
  )
}

/** The name a copy is offered, "Dips (copy)": of a long name as much as fits with "(copy)". */
function copyNameOf(name: string, copyOf: (name: string) => string) {
  const over = copyOf(name).length - maxExerciseName
  return copyOf(over > 0 ? name.slice(0, -over).trimEnd() : name)
}

/** Copies an exercise under a new name (asked for first): same groups and settings, no plan entries or logged sets. */
function CopyButton(props: { name: string; onCopy: (name: string) => Promise<boolean> }) {
  const t = useT().exercises.copy
  const [open, openForm, closeForm] = useOpened<true>()
  return (
    <AlertDialog open={!!open} onOpenChange={(open) => (open ? openForm(true) : closeForm())}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t.button(props.name)}>
          <Copy />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <CopyForm name={props.name} onCopy={props.onCopy} onCopied={closeForm} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** The copy's name, offered anew each time the dialog is opened. */
function CopyForm(props: { name: string; onCopy: (name: string) => Promise<boolean>; onCopied: () => void }) {
  const all = useT()
  const t = all.exercises.copy
  const [name, setName] = useState(() => copyNameOf(props.name, t.name))
  const [busy, run] = useBusy()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => {
      if (await props.onCopy(name.trim())) props.onCopied()
    })
  }

  return (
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
  )
}
