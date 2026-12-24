// Adds starter content (shared/training/starter/: groups.ts, exercises.ts, templates.ts) as ordinary rows, never
// changing a row that is there already, so adding twice changes nothing the second time. A group is there by its name, an
// exercise by its library id (library_id: renamed since, or added in another language) or else by its name, which links
// it to nothing; not by a name that is another library exercise's by now.
// Used by the wizard (a template), an empty Plan (a template) and Exercises (from the library, the standard groups).
// All in the language now (localStarter): the request's, so the names the client sends are the ones it shows, and a
// German setup adds German rows (ordinary data afterwards, never translated again).
import type { EntityManager, InferEntity, QueryResult } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { localDate } from '../../shared/dates.ts'
import { plainRows } from '../platform/orm-types.ts'
import { usualPlanIdOn } from './plan.ts'
import { Exercise, ExerciseGroup, MuscleGroup, PlanEntry } from './entities.ts'
import { isLibraryId } from './exercises.ts'
import { equipmentText } from '../../shared/training/starter/equipment.ts'
import { groupsOf } from '../../shared/training/starter/exercises.ts'
import { localStarter, type LocalStarterExercise } from '../../shared/training/starter/localized.ts'
import type { TemplateId } from '../../shared/training/starter/templates.ts'

export type StarterRequest = {
  template?: TemplateId // all groups, its exercises, and its days into today's plan
  library?: boolean // all groups and the library's common exercises
  exercises?: string[] // these library exercises (libraryExercise) and the groups they train
  groups?: boolean // the standard groups
}

export type StarterResult = { groups: number; exercises: number; entries: number } // how many rows were added

/** Why nothing was added: a template's days would go into a plan that has entries. setup.routes.ts makes it a 409. */
export type StarterRefused = { refused: 'plan not empty' }

/**
 * The library exercise a request means: by its id, or by its name in the language now, which an app still open on a
 * version from before the ids sends (no name reads like an id: starter.test.ts).
 */
const libraryExercise = (idOrName: unknown) => localStarter().exercises.find((exercise) => exercise.id === idOrName || exercise.name === idOrName)

/** Whether a request's idOrName means a library exercise. */
export const isLibraryExercise = (idOrName: unknown) => libraryExercise(idOrName) !== undefined

/** The exercises a template's days use, each once, in order of first use (in the language now). */
export function templateExercises(id: TemplateId): LocalStarterExercise[] {
  const template = localStarter().templates.find((t) => t.id === id)!
  const names = new Set(template.days.flatMap((day) => day.entries.map((entry) => entry.exercise)))
  return [...names].map((name) => libraryExercise(name)!)
}

const ownFields = ['id', 'name', 'archived', 'libraryId'] as const
type Own = Pick<InferEntity<typeof Exercise>, 'id' | 'name' | 'archived' | 'libraryId'>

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

/**
 * Runs an INSERT … ON CONFLICT (name) DO NOTHING: the id of the new row, or undefined when one of that name is there
 * already. (The query builder, as em.insert has no ON CONFLICT DO NOTHING.)
 */
async function insertedId(qb: { applyFilters(): Promise<void>; execute(method: 'run'): Promise<QueryResult> }) {
  await qb.applyFilters()
  const { affectedRows, row } = await qb.execute('run')
  return affectedRows ? Number(row!.id) : undefined
}

/** The names a library exercise can be added under, the first that is free: its own, its other ones, then numbered. */
function* namesFor({ name, aliases = [] }: LocalStarterExercise) {
  yield* [name, ...aliases]
  for (let n = 2; ; n++) yield `${name} ${n}`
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

    const result: StarterResult = { groups: 0, exercises: 0, entries: 0 }
    const sql = em as SqlEntityManager // the EntityManager of a SQL database: it has the query builder
    for (const name of groups)
      if ((await insertedId(sql.createQueryBuilder(MuscleGroup).insert({ name }).onConflict(['userId', 'name']).ignore())) !== undefined) result.groups++

    const groupIds = new Map((await em.find(MuscleGroup, {})).map((group) => [group.name, group.id]))
    const own = await linkedExercises(em, exercises)
    for (const e of exercises) {
      if (own.has(e.id)) continue // there already, under whatever name: left as it is, its groups too
      const add = (name: string) =>
        insertedId(
          sql
            .createQueryBuilder(Exercise)
            .insert({
              name,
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
            })
            .onConflict(['userId', 'name'])
            .ignore(),
        )
      for (const name of namesFor(e)) {
        const id = await add(name)
        const [named] = await plainRows(em, Exercise, { name }, { fields: [...ownFields] })
        // The name is another library exercise's, renamed to it: that one is not this one, so it takes its next name.
        if (id === undefined && named.libraryId !== e.id && isLibraryId(named.libraryId)) continue
        own.set(e.id, named)
        if (id === undefined) break // one of its name is there already: left as it is too, linked to nothing
        result.exercises++
        for (const group of groupsOf(e))
          await em.insert(ExerciseGroup, { exerciseId: id, groupId: groupIds.get(group)!, secondary: e.secondary.includes(group) ? 1 : 0 })
        break
      }
    }

    for (const day of template?.days ?? [])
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
        })
        result.entries++
      }
    return result
  })
}
