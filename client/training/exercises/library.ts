// What the library's texts need of the language shown.
import type { Locale } from '../../../shared/locale.ts'
import { variationsOf } from '../../../shared/training/library/families.ts'
import { everyStarter, localStarter, type LocalStarterExercise } from '../../../shared/training/starter/localized.ts'
import { libraryMeans } from '../../../shared/training/starter/match.ts'
import { getLocale } from '../../i18n/index.ts'
import type { Exercise } from '../types.ts'

const collators = new Map<Locale, Intl.Collator>() // one each: String.localeCompare makes a new one per call

function collator() {
  const locale = getLocale()
  let one = collators.get(locale)
  if (!one) collators.set(locale, (one = new Intl.Collator(locale, { sensitivity: 'base' })))
  return one
}

/** Whether two names are the same, in any case and with or without accents. */
export const sameName = (a: string, b: string) => collator().compare(a, b) === 0

/** The library exercise of an id, in the language shown; undefined for none (or none this version knows). */
export const libraryExercise = (id: string | null | undefined) => (id ? localStarter().exercises.find((exercise) => exercise.id === id) : undefined)

/** Its name. */
export const libraryName = (id: string | null | undefined) => libraryExercise(id)?.name

/** Whether an exercise is called as the library exercise of this id is, in any of the app's languages. */
export const isNamedAsLibrary = (id: string, name: string) =>
  everyStarter().some(({ exercises }) => sameName(exercises.find((exercise) => exercise.id === id)?.name ?? '', name))

/**
 * The one of yours that a library exercise is already, as the server sees it (addStarter), so adding it adds nothing:
 * linked to it (of several one not archived, of these the one with the library's name, else the oldest), else of its
 * name and linked to none.
 */
export function ownOf(have: readonly Exercise[], { id, name }: Pick<LocalStarterExercise, 'id' | 'name'>): Exercise | undefined {
  const linked = have.filter((exercise) => exercise.libraryId === id).sort((a, b) => Number(a.archived) - Number(b.archived) || a.id - b.id)
  const first = linked.filter((exercise) => exercise.archived === linked[0].archived)
  return first.find((exercise) => sameName(exercise.name, name)) ?? first[0] ?? have.find((exercise) => !exercise.libraryId && sameName(exercise.name, name))
}

/** The same, or else the one of yours, linked to none, that looks like it (as librarySuggestions): one not archived first. */
export function yoursOf(have: readonly Exercise[], exercise: Pick<LocalStarterExercise, 'id' | 'name'>): Exercise | undefined {
  const own = ownOf(have, exercise)
  if (own) return own
  const alike = have.filter(({ libraryId, name }) => !libraryId && libraryMeans(exercise.id, name))
  return alike.find(({ archived }) => !archived) ?? alike[0]
}

/** The next harder variation of a library exercise, by your name for it if you have it; undefined at the top of a family. */
export function harderName(libraryId: string | null | undefined, have: readonly Exercise[]) {
  const harder = libraryId ? libraryExercise(variationsOf(libraryId).harder) : undefined
  return harder && (yoursOf(have, harder)?.name ?? harder.name)
}
