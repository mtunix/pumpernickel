// Adds starter content (shared/training/starter/: groups.ts, exercises.ts, templates.ts) as ordinary rows, never
// changing a row that is there already, so adding twice changes nothing the second time. A group is there by its name, an
// exercise by its library id (library_id: renamed since, or added in another language) or else by its name, which links
// it to nothing; not by a name that is another library exercise's by now.
// Used by the wizard (a template), an empty Plan (a template) and Exercises (from the library, the standard groups).
// All in the language now (localStarter): the request's, so the names the client sends are the ones it shows, and a
// German setup adds German rows (ordinary data afterwards, never translated again).
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { localDate } from '../../shared/dates.ts'
import { insertIfNew, plainRows } from '../platform/orm-types.ts'
import { usualPlanIdOn } from './plan.ts'
import { Exercise, ExerciseGroup, MuscleGroup, PlanEntry } from './entities.ts'
import { isLibraryId } from './exercises.ts'
import { equipmentText } from '../../shared/training/starter/equipment.ts'
import { groupsOf, type StarterExerciseId } from '../../shared/training/starter/exercises.ts'
import { localStarter, type LocalStarterExercise } from '../../shared/training/starter/localized.ts'
import type { TemplateId } from '../../shared/training/starter/templates.ts'
import { arranged, type StarterWeek, weekOf } from '../../shared/training/starter/week.ts'

export type StarterRequest = {
  template?: TemplateId // all groups, its exercises, and its days into today's plan
  week?: StarterWeek // the days the template goes on (isWeekFor), else its own
  library?: boolean // all groups and the library's common exercises
  exercises?: string[] // these library exercises (libraryExercise) and the groups they train
  groups?: boolean // the standard groups
}

export type StarterResult = { groups: number; exercises: number; entries: number } // how many rows were added

/** Why nothing was added: a template's days would go into a plan that has entries. setup.routes.ts makes it a 409. */
type StarterRefused = { refused: 'plan not empty' }

/**
 * The library exercise a request means: by its id, or by its name in the language now, which an app still open on a
 * version from before the ids sends (no name reads like an id: starter.test.ts).
 */
const libraryExercise = (idOrName: unknown) => localStarter().exercises.find((exercise) => exercise.id === idOrName || exercise.name === idOrName)

/** Whether a request's idOrName means a library exercise. */
export const isLibraryExercise = (idOrName: unknown) => libraryExercise(idOrName) !== undefined

/** The exercises a template's days use, each once, in order of first use (in the language now). */
function templateExercises(id: TemplateId): LocalStarterExercise[] {
  const template = localStarter().templates.find((t) => t.id === id)!
  const names = new Set(template.days.flatMap((day) => day.entries.map((entry) => entry.exercise)))
  return [...names].map((name) => libraryExercise(name)!)
}

const ownFields = ['id', 'name', 'archived', 'libraryId'] as const
export type Own = Pick<InferEntity<typeof Exercise>, 'id' | 'name' | 'archived' | 'libraryId'>

/**
 * The person's own exercise of each library one that has any linked to it, by library id. Of several (a copy keeps the
 * link) one not archived, of these the one with the library's name, else the oldest.
 */
async function linkedExercises(em: EntityManager, exercises: LocalStarterExercise[]) {
  const libraryIds = exercises.map((exercise) => exercise.id)
  const linked: Own[] = await plainRows(em, Exercise, { libraryId: { $in: libraryIds } }, { fields: [...ownFields], orderBy: { id: 'asc' } })
  const own = new Map<string, Own>()
  for (const { id, name } of exercises) {
    const same = linked.filter((row) => row.libraryId === id)
    const active = same.filter((row) => !row.archived)
    const from = active.length ? active : same
    if (from.length) own.set(id, from.find((row) => row.name === name) ?? from[0])
  }
  return own
}

/** The names a library exercise can be added under, the first that is free: its own, its other ones, then numbered. */
function* namesFor({ name, aliases = [] }: LocalStarterExercise) {
  yield* [name, ...aliases]
  for (let n = 2; ; n++) yield `${name} ${n}`
}

/** Whether an exercise with a library exercise's name is another one of the library, renamed to it. */
const isAnothers = ({ libraryId }: Own, id: string) => libraryId !== id && isLibraryId(libraryId)

/** Adds muscle groups not there yet, by name; how many there were to add. */
async function addGroups(em: EntityManager, names: string[]) {
  let added = 0
  for (const name of names) if (await insertIfNew(em, MuscleGroup, { name })) added++
  return added
}

/**
 * Adds library exercises the person hasn't yet, with their groups (which are there: addGroups). The person's own one of
 * each, by library id, and how many were added.
 */
async function addExercises(em: EntityManager, exercises: LocalStarterExercise[]) {
  const groupIds = new Map((await em.find(MuscleGroup, {})).map((group) => [group.name, group.id]))
  const own = await linkedExercises(em, exercises)
  let added = 0
  for (const e of exercises) {
    if (own.has(e.id)) continue // there already, under whatever name: left as it is, its groups too
    const columns = {
      measure: e.measure ?? 'reps',
      track: e.track,
      assisted: e.assisted ? 1 : 0,
      easier: e.easier ?? null,
      bodyweight: e.bodyweight ? 1 : 0,
      ownEffort: e.ownEffort ? 1 : 0,
      activityCode: e.activityCode,
      minutesPerSet: e.minutesPerSet,
      libraryId: e.id,
      equipment: equipmentText(e.needs),
    }
    for (const name of namesFor(e)) {
      const id = (await insertIfNew(em, Exercise, { name, ...columns }))?.id
      const [named] = await plainRows(em, Exercise, { name }, { fields: [...ownFields] })
      // The name is another library exercise's, renamed to it: that one is not this one, so it takes its next name.
      if (id === undefined && isAnothers(named, e.id)) continue
      own.set(e.id, named)
      if (id === undefined) break // one of its name is there already: left as it is too, linked to nothing
      added++
      for (const group of groupsOf(e))
        await em.insert(ExerciseGroup, { exerciseId: id, groupId: groupIds.get(group)!, secondary: e.secondary.includes(group) ? 1 : 0 })
      break
    }
  }
  return { own, added }
}

/** The library exercise of an id, named in the language now. */
export const libraryEntry = (id: StarterExerciseId) => libraryExercise(id)!

/**
 * The person's exercise that only has a library exercise's name, which addFromLibrary would answer rather than add one,
 * for one that none of theirs is linked to; undefined: it would add it.
 */
export async function namedAs(em: EntityManager, id: StarterExerciseId): Promise<Own | undefined> {
  for (const name of namesFor(libraryEntry(id))) {
    const [named] = await plainRows(em, Exercise, { name }, { fields: [...ownFields] })
    if (!named || !isAnothers(named, id)) return named
  }
}

/**
 * Adds one library exercise and its groups as addStarter does: the person's own one afterwards, which may be one of its
 * name linked to nothing. In the caller's transaction.
 */
export async function addFromLibrary(em: EntityManager, id: StarterExerciseId): Promise<Own> {
  const exercise = libraryEntry(id)
  await addGroups(em, groupsOf(exercise))
  return (await addExercises(em, [exercise])).own.get(id)!
}

/**
 * Adds what was asked for in one transaction. Plan entries only go into the usual plan that applies today (also during
 * a holiday), and only while it has none: otherwise refused, before anything is added.
 */
export async function addStarter(em: EntityManager, request: StarterRequest): Promise<StarterResult | StarterRefused> {
  const starter = localStarter()
  const template = request.template ? starter.templates.find((t) => t.id === request.template)! : undefined
  const wanted = [
    ...(template ? templateExercises(template.id) : []),
    ...(request.library ? starter.exercises.filter((exercise) => exercise.common) : []),
    ...(request.exercises ?? []).map((idOrName) => libraryExercise(idOrName)!),
  ]
  const exercises = [...new Map(wanted.map((exercise) => [exercise.id, exercise])).values()] // each once
  const allGroups = !!(template || request.library || request.groups)
  const groups = allGroups ? [...starter.groups] : [...new Set(exercises.flatMap(groupsOf))]

  return em.transactional(async (em) => {
    const planId = await usualPlanIdOn(em, localDate())
    if (template?.days.length && (await em.count(PlanEntry, { planId })) > 0) return { refused: 'plan not empty' } as const

    const result: StarterResult = { groups: await addGroups(em, groups), exercises: 0, entries: 0 }
    const { own, added } = await addExercises(em, exercises)
    result.exercises = added

    for (const day of template ? arranged(template, request.week ?? weekOf(template)) : [])
      for (const [index, entry] of day.entries.entries()) {
        const exercise = own.get(libraryExercise(entry.exercise)!.id)!
        if (exercise.archived) continue
        await em.insert(PlanEntry, {
          planId,
          weekday: day.weekday,
          position: index + 1,
          exerciseId: exercise.id,
          sets: entry.sets,
          reps: entry.reps,
          notes: entry.notes ?? '',
          optional: entry.optional ? 1 : 0,
          minutes: entry.minutes ?? null,
        })
        result.entries++
      }
    return result
  })
}
