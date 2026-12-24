// What the library's texts need of the language shown.
import type { Locale } from '../../../shared/locale.ts'
import { everyStarter, localStarter } from '../../../shared/training/starter/localized.ts'
import { getLocale } from '../../i18n/index.ts'

const collators = new Map<Locale, Intl.Collator>() // one each: String.localeCompare makes a new one per call

function collator() {
  const locale = getLocale()
  let one = collators.get(locale)
  if (!one) collators.set(locale, (one = new Intl.Collator(locale, { sensitivity: 'base' })))
  return one
}

/** Whether two names are the same, in any case and with or without accents. */
export const sameName = (a: string, b: string) => collator().compare(a, b) === 0

/** The name of the library exercise of an id, in the language shown; undefined for none (or none this version knows). */
export const libraryName = (id: string | null | undefined) => (id ? localStarter().exercises.find((exercise) => exercise.id === id)?.name : undefined)

/** Whether an exercise is called as the library exercise of this id is, in any of the app's languages. */
export const isNamedAsLibrary = (id: string, name: string) =>
  everyStarter().some(({ exercises }) => sameName(exercises.find((exercise) => exercise.id === id)?.name ?? '', name))
