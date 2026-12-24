// What your exercises need, on Exercises (ExercisesPage.tsx): a line on each card, and all that don't say it together.
import { useState } from 'react'
import type { Equipment } from '../../../shared/training/starter/equipment.ts'
import { neededBy } from '../../../shared/training/starter/exercises.ts'
import { useT } from '../../i18n/index.ts'
import type { Exercise } from '../types.ts'
import { EquipmentChips, useEquipmentText } from '../EquipmentChips.tsx'

type OnSave = (equipment: Equipment[] | null) => void

/** What an exercise needs, "Equipment: Barbell, Bench"; opened, it is changed by ticking. */
export function ExerciseEquipment(props: { exercise: Exercise; onSave: OnSave }) {
  const t = useT().exercises.equipment
  const text = useEquipmentText()
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer py-1">{t.needs(text(neededBy(props.exercise)))}</summary>
      <div className="mt-1">
        <NeedsChips {...props} />
      </div>
    </details>
  )
}

/**
 * The equipment to tick with "None needed", which tapped again is not said. With the last kind unticked one of your own
 * is not said either: that it needs nothing is said on purpose. (A linked one then needs none: not said, it would need
 * what the library says again.)
 */
function NeedsChips({ exercise, onSave }: { exercise: Exercise; onSave: OnSave }) {
  const t = useT().exercises.equipment
  const needs = neededBy(exercise)
  const library = neededBy({ libraryId: exercise.libraryId })
  return (
    <EquipmentChips
      label={t.needsOf(exercise.name)}
      list={needs}
      onChange={(list) => onSave(list.length || library ? list : null)}
      onNone={() => onSave(needs?.length === 0 ? null : [])}
    />
  )
}

/**
 * Your exercises that don't say what they need, folded away, each to be filled in at once. The list stays as it was
 * opened: one ticked keeps its place for a second tick, and goes when the list is closed.
 */
export function UnsaidEquipment(props: { exercises: Exercise[]; onSave: (exercise: Exercise, equipment: Equipment[] | null) => void }) {
  const t = useT().exercises.equipment
  const [opened, setOpened] = useState<number[]>() // while open: those listed
  const unsaid = props.exercises.filter((exercise) => neededBy(exercise) === null)
  const listed = props.exercises.filter((exercise) => opened?.includes(exercise.id))
  if (!opened && unsaid.length === 0) return null
  return (
    <details
      className="text-sm text-muted-foreground"
      onToggle={(event) => setOpened(event.currentTarget.open ? unsaid.map((exercise) => exercise.id) : undefined)}
    >
      <summary className="cursor-pointer font-medium text-foreground">{unsaid.length ? t.unsaid(unsaid.length) : t.allSaid}</summary>
      <p className="mt-2">{t.unsaidText}</p>
      <ul className="mt-2 divide-y rounded-lg border">
        {listed.map((exercise) => (
          <li key={exercise.id} aria-label={exercise.name} className="flex flex-col gap-1.5 px-3 py-2">
            <span className="text-foreground">{exercise.name}</span>
            <NeedsChips exercise={exercise} onSave={(equipment) => props.onSave(exercise, equipment)} />
          </li>
        ))}
      </ul>
    </details>
  )
}
