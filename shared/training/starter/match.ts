// Finding a library exercise by its names (exercises.ts): what is typed into the search of Add from library, and which one
// a person's own exercise looks like, to suggest linking it (exercises.library_id). Only ever a suggestion, which the
// person confirms; nothing is linked by it.
import { everyStarter } from './localized.ts'

/** A name's words: lower case, no accents or punctuation (farmer's: farmers). */
const wordsOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** An English word without its plural: dips, crunches, flies (flyes), calves; press stays. ("Biceps" loses its s too.) */
const singular = (word: string) =>
  word
    .replace(/fl(ies|yes?)$/, 'fly')
    .replace(/calves$/, 'calf')
    .replace(/(ss|sh|ch|x)es$/, '$1')
    .replace(/(?<=.[^s])s$/, '')

/**
 * Two forms of a name: its words in any order ("Nordic curl, negative"), and as written in one word ("Pullups"), where
 * only the end can be a plural ("Bizeps-Curls" is the "Bizepscurl").
 */
function keysOf(name: string) {
  const words = wordsOf(name)
  return [words.map(singular).toSorted().join(' '), singular(words.join(''))]
}

const keysOfNames = new Map<string, string[]>()

/** keysOf, each name worked out once: those of your exercises are asked for with every change on Training. */
function keptKeysOf(name: string) {
  let keys = keysOfNames.get(name)
  if (!keys) keysOfNames.set(name, (keys = keysOf(name)))
  return keys
}

/** Whether a search finds a library exercise: one of its names holds every word typed, or all of them run together. */
export function libraryFinds(exercise: { name: string; aliases?: string[] }, query: string) {
  const typed = wordsOf(query)
  return [exercise.name, ...(exercise.aliases ?? [])].map(wordsOf).some((words) => {
    const name = words.join(' ')
    return typed.every((word) => name.includes(singular(word))) || words.join('').includes(singular(typed.join('')))
  })
}

let library: Map<string, string> | undefined

/** The library's names and other names in every language, by their keys: the id each means. */
function libraryKeys() {
  library ??= new Map(
    everyStarter().flatMap(({ exercises }) =>
      exercises.flatMap(({ id, name, aliases = [] }) => [name, ...aliases].flatMap((called) => keysOf(called).map((key) => [key, id] as const))),
    ),
  )
  return library
}

/**
 * The id of the library exercise of this name, or undefined: whatever its case, punctuation, word order and plural s, by
 * its other names too, in any of the app's languages. The whole name must match: "Weighted pull-up 1RM" is none.
 */
export function libraryMatch(name: string): string | undefined {
  const keys = libraryKeys()
  return keysOf(name)
    .map((key) => keys.get(key))
    .find((id) => id !== undefined)
}

const keysOfOne = new Map<string, Set<string>>()

/**
 * Whether a name means this library exercise, as libraryMatch says, but held against this one's names only: cheap enough
 * for each card on Training, where the index of every name isn't.
 */
export function libraryMeans(libraryId: string, name: string) {
  let keys = keysOfOne.get(libraryId)
  if (!keys) {
    const inEach = everyStarter().flatMap(({ exercises }) => exercises.filter(({ id }) => id === libraryId))
    keys = new Set(inEach.flatMap((exercise) => [exercise.name, ...(exercise.aliases ?? [])]).flatMap(keysOf))
    keysOfOne.set(libraryId, keys)
  }
  return keptKeysOf(name).some((key) => keys.has(key))
}

/** What a suggestion needs to know of a person's exercise. */
type Own = { name: string; archived: boolean; libraryId?: string | null }

/**
 * The person's exercises that look like one of the library, with its id, those not archived first. Not one that is
 * linked, nor one whose library exercise another of theirs is linked to: they have that one, and this is another.
 */
export function librarySuggestions<T extends Own>(own: readonly T[]): { exercise: T; libraryId: string }[] {
  const linked = new Set(own.map((exercise) => exercise.libraryId))
  return own
    .toSorted((a, b) => Number(a.archived) - Number(b.archived))
    .flatMap((exercise) => {
      const libraryId = exercise.libraryId ? undefined : libraryMatch(exercise.name)
      return libraryId && !linked.has(libraryId) ? [{ exercise, libraryId }] : []
    })
}
