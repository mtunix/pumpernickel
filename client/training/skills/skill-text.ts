// How a skill, its steps and their targets are written. Exercises go by their names in the library.
import { skillOf } from '../../../shared/training/skills/graph.ts'
import type { Target } from '../../../shared/training/skills/skills.ts'
import { weekdayName } from '../../common/dates.ts'
import { getT } from '../../i18n/index.ts'
import { libraryExercise, libraryName } from '../exercises/library.ts'

/** The name of a library exercise, in the language shown. */
export const exerciseName = (id: string) => libraryName(id) ?? id

/** A skill's name: its own where it has one, else its goal's. */
export const skillName = (id: string) => getT().skills.names[id] ?? exerciseName(skillOf(id)?.goal ?? id)

export const countsSeconds = (exercise: string) => libraryExercise(exercise)?.measure === 'seconds'

// (Amounts have no-break spaces, so that none is torn apart at the end of a line.)

/** What is counted for an exercise: "15 s", "8" (reps). */
export const amountText = (amount: number, exercise: string) => (countsSeconds(exercise) ? `${amount}\u00a0${getT().sets.secondsUnit}` : `${amount}`)

/** "3 × 15 s", "3 × 10 s per side", "3 × 3, 5 s down each". */
export function targetText({ sets, amount, lowering }: Target, exercise: string) {
  const t = getT()
  const perSide = libraryExercise(exercise)?.perSide ? ` ${t.setup.library.perSide}` : ''
  return `${sets}\u00a0×\u00a0${amountText(amount, exercise)}${perSide}${lowering ? t.skills.lowering(lowering) : ''}`
}

/** "Mon, Thu" */
export const weekdaysText = (weekdays: readonly number[]) => weekdays.map((weekday) => weekdayName(weekday, 'short')).join(', ')
