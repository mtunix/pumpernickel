// Which exercises can stand in for another (a day's on Training, a holiday's on Plan): of yours and of the library, those
// for the same muscles that need only what is there, the best first. Only ever a list to pick from.
import { laterThan, levelOf, opens, stepOf } from './skills/graph.ts'
import type { Skill } from './skills/skills.ts'
import { type Equipment, fits } from './starter/equipment.ts'
import { neededBy, type StarterExercise, starterExercises } from './starter/exercises.ts'
import { type LocalStarterExercise, standardGroup } from './starter/localized.ts'
import { libraryMatch } from './starter/match.ts'

/** What a swap needs to know of a person's exercise. */
export type SwapExercise = {
  id: number
  name: string
  groupIds: number[]
  secondaryGroupIds?: number[]
  archived: boolean
  libraryId?: string | null
  equipment?: Equipment[] | null
}

/** One to swap to: yours (id), or one of the library to add first (libraryId alone). */
export type Swap = {
  id?: number
  libraryId?: string
  name: string
  /** What it needs; null: yours, not said (nor by its name), so it may not fit */
  needs: Equipment[] | null
}

const byId = new Map<string, StarterExercise>(starterExercises.map((exercise) => [exercise.id, exercise]))

/** The library exercise one of yours is: as linked, else as its name says (only to rank it and for its needs, nothing is linked). */
const libraryOf = (exercise: SwapExercise) => byId.get(exercise.libraryId ?? libraryMatch(exercise.name) ?? '')

/**
 * The muscles an exercise of yours is done for, as keys: a standard group by its place in the library's list, whatever
 * the language it is named in, one of your own by its id. While none of its groups is said to help, those the library
 * says only help don't count (exercises from before there were any have all as main ones), and with no groups at all it is
 * done for the library's.
 */
function mainMuscles(exercise: SwapExercise, groups: readonly { id: number; name: string }[]) {
  const library = libraryOf(exercise)
  const keyed = new Map(groups.map(({ id, name }) => [id, muscle(name) ?? `your ${id}`]))
  const main = exercise.groupIds.filter((id) => !exercise.secondaryGroupIds?.includes(id)).flatMap((id) => keyed.get(id) ?? [])
  if (!library || exercise.secondaryGroupIds?.length) return main
  const helping = library.secondary.map(muscle)
  const without = main.filter((key) => !helping.includes(key))
  return without.length ? without : main.length ? main : muscles(library)
}

const places = new Map<string, number>() // of the names asked for so far: comparing them is most of the work
const muscle = (name: string) => {
  const place = places.get(name) ?? standardGroup(name)
  places.set(name, place)
  return place < 0 ? undefined : `standard ${place}`
}
const muscles = (library: { primary: readonly string[] }) => library.primary.flatMap((name) => muscle(name) ?? [])

/**
 * Where others are on the way of the skills, seen from one exercise, to compare in this order: 0, a step of its skill it
 * doesn't come before, 1, one off that way, or 2, one further on, in its skill or in one that builds on it; how many
 * skills further; and how many levels away (in a skill further on: which level).
 */
function wayFrom(from: string | undefined): (to: string | undefined) => number[] {
  const here = stepOf(from ?? '')
  const offIt = [1, 0, 0]
  if (!here) return () => offIt
  const later = laterThan(here.skill, from!)
  const further = new Map<Skill, number>() // the skills that build on this one, and how many skills on
  for (let on = opens(here.skill), n = 1; on.length; on = on.flatMap((skill) => opens(skill)), n++)
    for (const skill of on) if (!further.has(skill)) further.set(skill, n)
  return (to) => {
    const there = stepOf(to ?? '')
    if (!there) return offIt
    const level = levelOf(there.skill, to!)
    if (there.skill === here.skill) return [later.includes(to!) ? 2 : 0, 0, Math.abs(level - levelOf(here.skill, from!))]
    const skills = further.get(there.skill)
    return skills ? [2, skills, level] : offIt
  }
}

/**
 * What can stand in for an exercise, the best first. One of yours that isn't archived, or of the library (as named in
 * `library`, the language shown) that you don't have, shares a main muscle with it, isn't on that day already (onDay:
 * ids of yours) and needs only what is there (have; null: everything). A demanding one of the library is left out,
 * unless the exercise is demanding itself: nobody is talked into handstand push-ups they never did. A step of a skill
 * held with straight arms (front levers) only stands in for another step of it: one chooses such a skill.
 *
 * The order: those that don't say what they need last; then the same family (families: library ids from easy to hard),
 * the nearest first and an easier one before a harder one; the same movement pattern; more main muscles shared; yours;
 * the library's common ones; of a skill's steps those not further on than it before others, and those further on last
 * (wayFrom); by name. But of a family's equals the easiest comes first when one of them is the first choice (sliding leg
 * curls before Nordic curl negatives).
 */
export function swapsFor(
  exercise: SwapExercise,
  given: {
    own: readonly SwapExercise[]
    groups: readonly { id: number; name: string }[]
    library: readonly LocalStarterExercise[]
    have: readonly Equipment[] | null
    onDay: readonly number[]
    families?: readonly (readonly string[])[]
  },
): Swap[] {
  const { own, groups, have, onDay, families = [] } = given
  const itself = libraryOf(exercise)
  const main = new Set(mainMuscles(exercise, groups))
  const family = families.find((ids) => itself && ids.includes(itself.id)) ?? []

  const way = wayFrom(itself?.id)

  /** How far along its family another is, an easier one half a step nearer; no relative: farther than any. */
  const distance = (library?: { id: string }) => {
    if (library && library.id === itself?.id) return 0
    if (!library || !family.includes(library.id)) return Infinity
    const steps = family.indexOf(library.id) - family.indexOf(itself!.id)
    return steps < 0 ? -steps - 0.5 : steps
  }
  const isOfAnotherSkill = (id: string) => {
    const skill = stepOf(id)?.skill
    return !!skill?.straightArm && skill !== stepOf(itself?.id ?? '')?.skill
  }
  const candidate = (swap: Swap, trains: readonly string[], library?: { id: string; pattern: string; common?: boolean }) => {
    const shared = trains.filter((key) => main.has(key)).length
    const samePattern = library?.pattern !== undefined && library.pattern === itself?.pattern
    // The lower the better, compared in this order.
    const rank = [Number(swap.needs === null), distance(library), Number(!samePattern), -shared, Number(swap.id === undefined), Number(!library?.common)]
    return { swap, shared, rank, library, way: way(library?.id) }
  }

  const yours = own
    .filter((other) => other.id !== exercise.id && !other.archived && !onDay.includes(other.id))
    .map((other) =>
      candidate({ id: other.id, name: other.name, needs: neededBy(other) ?? libraryOf(other)?.needs ?? null }, mainMuscles(other, groups), libraryOf(other)),
    )
  const taken = new Set(own.map((other) => libraryOf(other)?.id)) // archived ones too: you put those away
  const others = given.library
    .filter(({ id }) => !taken.has(id) && (!byId.get(id)?.demanding || itself?.demanding) && !isOfAnotherSkill(id))
    .map((other) => candidate({ libraryId: other.id, name: other.name, needs: other.needs }, muscles(other), other))

  const found = [...yours, ...others]
    .filter(({ swap, shared }) => shared > 0 && (swap.needs === null || fits(swap.needs, have)))
    .sort((a, b) => {
      const [one, other] = [
        [...a.rank, ...a.way],
        [...b.rank, ...b.way],
      ]
      const at = one.findIndex((value, i) => value !== other[i])
      return at < 0 ? a.swap.name.localeCompare(b.swap.name) : one[at] < other[at] ? -1 : 1
    })
  // The first choice is never the harder of two of a family that are equals but for their names.
  const [first] = found
  const kin = families.find((ids) => first?.library && ids.includes(first.library.id))
  const equals = found.filter(({ library, rank }) => library && kin?.includes(library.id) && rank.every((value, i) => value === first.rank[i]))
  const easiest = equals.sort((a, b) => kin!.indexOf(a.library!.id) - kin!.indexOf(b.library!.id))[0] ?? first
  return (easiest === first ? found : [easiest, ...found.filter((one) => one !== easiest)]).map(({ swap }) => swap)
}
