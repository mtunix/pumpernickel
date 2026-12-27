import { useState } from 'react'
import { useUnits } from '../../common/units.ts'
import type { Band } from '../../../shared/training/bands.ts'
import type { SetValues } from '../../../shared/training/rules.ts'
import { hintedKg, type Hint } from '../progression.ts'
import { setFields, type SetFields, type TypedSet, typedOf, valuesOf } from '../set-fields.ts'
import { notesSets, setLabel, suggestedBands, suggestedSet } from '../sets.ts'
import type { DayEntry, Exercise } from '../types.ts'

/** The set an exercise's card would log now. */
export type NextSet = {
  fields: SetFields // which it has
  typed: TypedSet // what they show
  suggested: SetValues // what they show until something is typed or picked
  values: SetValues | undefined // undefined: a field holds no number (yet), or an assisted set's bands are not picked
  label: string // "8 × 20 kg"; "" for an exercise that notes nothing per set, and without values
  type: (changed: Partial<TypedSet>) => void
  pickBands: (bands: TypedSet['bands']) => void // apart from what is typed: until picked they follow the suggestion
  reset: () => void // logged: back to what is suggested
}

/** The next set of an exercise on its card: the one before it again, as typed over and picked. hint: the card's next step. */
export function useNextSet(entry: DayEntry, exercise: Exercise | undefined, bands: readonly Band[], hint: Hint | null): NextSet {
  const [typedOver, setTypedOver] = useState<Omit<TypedSet, 'bands'>>() // unset: the suggestion
  const [picked, setPicked] = useState<{ bands: TypedSet['bands'] }>() // unset: the suggestion
  const units = useUnits()
  const fields = setFields(exercise)
  const suggested = suggestedSet(entry)
  const typed: TypedSet = {
    ...(typedOver ?? typedOf(suggested, units)),
    bands: picked ? picked.bands : suggestedBands(entry, bands, fields.assisted),
  }
  const values = valuesOf(typed, fields, units, undefined, [suggested.weightKg, hintedKg(hint)])
  return {
    fields,
    typed,
    suggested,
    values,
    label: notesSets(exercise?.track) && values ? setLabel(values, exercise?.measure ?? 'reps', units, bands, fields.assisted) : '',
    type: (changed) => setTypedOver({ ...typed, ...changed }),
    pickBands: (bands) => setPicked({ bands }),
    reset() {
      setTypedOver(undefined)
      setPicked(undefined)
    },
  }
}
