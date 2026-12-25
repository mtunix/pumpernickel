// A set's fields on the Training screen: which ones an exercise has, what they show for a set's values, and the values
// of what is typed in them. The next set (Log, the hang timer) and a done set under Details go by the same rule: text
// that is no number a set can hold ("12x", "22," still being typed) is never dropped. The set has no values then, so
// nothing of it is sent until the field holds a number or is empty; meanwhile the field is marked. (Only the bands
// tapped for a done set are sent before, with the numbers it has: set-inputs.tsx DoneSetRow.)
import { bandOrderOf } from '../../shared/training/bands.ts'
import type { SetValues } from '../../shared/training/rules.ts'
import { getUnits, type UnitSystem } from '../common/units.ts'
import { fieldText, loadText, notesSets, parseAmount, parseKg } from './sets.ts'
import type { Exercise } from './types.ts'

/** Which fields a set of an exercise has, besides its reps (or seconds). An exercise may have kg and bands both. */
export type SetFields = {
  seconds: boolean // the reps field counts seconds
  easier: string | null // the easier variation whose reps are noted too; null: none
  timed: boolean // the reps done within the seconds (held exercises that count them)
  kg: boolean
  bands: boolean
  assisted: boolean // the bands help: a set says which, or that it had none (undefined in TypedSet: not said yet)
}

/** The fields of an exercise's sets. One that tracks nothing per set has reps and kg, for its done sets' Details. */
export function setFields(exercise: Pick<Exercise, 'measure' | 'track' | 'assisted' | 'easier' | 'countsReps'> | undefined): SetFields {
  const track = exercise?.track ?? 'sets'
  const seconds = exercise?.measure === 'seconds'
  return {
    seconds,
    easier: exercise?.easier ?? null,
    timed: seconds && !!exercise?.countsReps,
    kg: !notesSets(track) || track === 'weighted' || track === 'weighted_bands',
    bands: track === 'bands' || track === 'weighted_bands',
    assisted: bandOrderOf(exercise) === 'least help first',
  }
}

/** A set as its fields hold it: the numbers as typed, the bands as picked (null: none; undefined: not picked yet). */
export type TypedSet = { reps: string; easier: string; timed: string; kg: string; bands: number[] | null | undefined }

/** Nothing noted. */
export const noValues: SetValues = { reps: null, weightKg: null, easierReps: null, timedReps: null, bands: null }

/** What the fields show for a set's values (one of a day saved on the phone before a field was there lacks it: empty). */
export const typedOf = (values: SetValues, units: UnitSystem = getUnits()): TypedSet => ({
  reps: fieldText(values.reps),
  easier: fieldText(values.easierReps),
  timed: fieldText(values.timedReps ?? null),
  kg: loadText(values.weightKg, units),
  bands: values.bands ?? null,
})

/**
 * The values of a set as typed, an empty field's null; undefined while one of its fields holds no number (yet), or an
 * assisted set says neither its bands nor that it had none (logged without, it would be the best there is). What
 * the exercise has no field for is not read: it stays as in `stored` (kg noted before the exercise changed to bands).
 * filledKg: the kg the field may have been filled from (a next set's: those suggested, the hint's), kept exactly (parseKg).
 */
export function valuesOf(
  typed: TypedSet,
  fields: SetFields,
  units: UnitSystem = getUnits(),
  stored: SetValues = noValues,
  filledKg: readonly (number | null | undefined)[] = [stored.weightKg],
): SetValues | undefined {
  const reps = parseAmount(typed.reps)
  const easierReps = fields.easier ? parseAmount(typed.easier) : stored.easierReps
  const timedReps = fields.timed ? parseAmount(typed.timed) : stored.timedReps
  const weightKg = fields.kg ? parseKg(typed.kg, units, ...filledKg) : stored.weightKg
  if (fields.assisted && typed.bands === undefined) return undefined
  if (reps === undefined || easierReps === undefined || timedReps === undefined || weightKg === undefined) return undefined
  return { reps, weightKg, easierReps, timedReps, bands: (fields.bands ? typed.bands : stored.bands) ?? null }
}

const sameBands = (a: SetValues['bands'], b: SetValues['bands']) => (a ?? []).join() === (b ?? []).join()

/** Whether two sets hold the same (bands left out: none). */
export const sameValues = (a: SetValues, b: SetValues) =>
  a.reps === b.reps && a.weightKg === b.weightKg && a.easierReps === b.easierReps && a.timedReps === b.timedReps && sameBands(a.bands, b.bands)

/**
 * The fields once the set's values changed from `before` to `now` somewhere else (a reload, another phone): a field
 * whose value changed shows the new one, the others keep what is typed.
 */
export function followed(typed: TypedSet, before: SetValues, now: SetValues, units: UnitSystem = getUnits()): TypedSet {
  const shown = typedOf(now, units)
  return {
    reps: before.reps === now.reps ? typed.reps : shown.reps,
    easier: before.easierReps === now.easierReps ? typed.easier : shown.easier,
    timed: before.timedReps === now.timedReps ? typed.timed : shown.timed,
    kg: before.weightKg === now.weightKg ? typed.kg : shown.kg,
    bands: sameBands(before.bands, now.bands) ? typed.bands : shown.bands,
  }
}
