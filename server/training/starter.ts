// Adds starter content (shared/training/starter/: groups.ts, exercises.ts, templates.ts) as ordinary rows: by name,
// never changing a row that is there already (a same-named exercise keeps its settings and groups), so adding twice
// changes nothing the second time.
// Used by the wizard (a template), an empty Plan (a template) and Exercises (from the library, the standard groups).
// All in the language now (localStarter): the request's, so the names the client sends are the ones it shows, and a
// German setup adds German rows (ordinary data afterwards, never translated again).
import type { EntityManager, QueryResult } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { localDate } from '../../shared/dates.ts'
import { usualPlanIdOn } from './plan.ts'
import { Exercise, ExerciseGroup, MuscleGroup, PlanEntry } from './entities.ts'
import { localStarter, type LocalStarterExercise } from '../../shared/training/starter/localized.ts'
import type { TemplateId } from '../../shared/training/starter/templates.ts'

export type StarterRequest = {
  template?: TemplateId // all groups, its exercises, and its days into today's plan
  library?: boolean // all groups and the whole library
  exercises?: string[] // these library exercises and the groups they train
  groups?: boolean // the standard groups
}

export type StarterResult = { groups: number; exercises: number; entries: number } // how many rows were added

/** Why nothing was added: a template's days would go into a plan that has entries. setup.routes.ts makes it a 409. */
export type StarterRefused = { refused: 'plan not empty' }

/** The library in the language now, by name. */
const libraryByName = () => new Map(localStarter().exercises.map((exercise) => [exercise.name, exercise]))

/** Whether name is a library exercise as named in the language now. */
export const isLibraryExercise = (name: unknown) => typeof name === 'string' && libraryByName().has(name)

/** The exercises a template's days use, each once, in order of first use (in the language now). */
export function templateExercises(id: TemplateId): LocalStarterExercise[] {
  const template = localStarter().templates.find((t) => t.id === id)!
  const library = libraryByName()
  const names = new Set(template.days.flatMap((day) => day.entries.map((entry) => entry.exercise)))
  return [...names].map((name) => library.get(name)!)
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

/**
 * Adds what was asked for in one transaction. Plan entries only go into the usual plan that applies today (also during
 * a holiday), and only while it has none: otherwise refused, before anything is added.
 */
export async function addStarter(em: EntityManager, request: StarterRequest): Promise<StarterResult | StarterRefused> {
  const starter = localStarter()
  const library = libraryByName()
  const template = request.template ? starter.templates.find((t) => t.id === request.template)! : undefined
  const exercises = new Map<string, LocalStarterExercise>()
  for (const exercise of template ? templateExercises(template.id) : []) exercises.set(exercise.name, exercise)
  for (const exercise of request.library ? starter.exercises : []) exercises.set(exercise.name, exercise)
  for (const name of request.exercises ?? []) exercises.set(name, library.get(name)!)
  const allGroups = !!(template || request.library || request.groups)
  const groups = allGroups ? [...starter.groups] : [...new Set([...exercises.values()].flatMap((e) => e.groups))]

  return em.transactional(async (em) => {
    const planId = await usualPlanIdOn(em, localDate())
    if (template?.days.length && (await em.count(PlanEntry, { planId })) > 0) return { refused: 'plan not empty' } as const

    const result: StarterResult = { groups: 0, exercises: 0, entries: 0 }
    const sql = em as SqlEntityManager // the EntityManager of a SQL database: it has the query builder
    for (const name of groups)
      if ((await insertedId(sql.createQueryBuilder(MuscleGroup).insert({ name }).onConflict(['userId', 'name']).ignore())) !== undefined) result.groups++

    for (const e of exercises.values()) {
      const id = await insertedId(
        sql
          .createQueryBuilder(Exercise)
          .insert({
            name: e.name,
            measure: e.measure ?? 'reps',
            track: e.track,
            easier: e.easier ?? null,
            bodyweight: e.bodyweight ? 1 : 0,
            ownEffort: e.ownEffort ? 1 : 0,
            activityCode: e.activityCode,
            minutesPerSet: e.minutesPerSet,
          })
          .onConflict(['userId', 'name'])
          .ignore(),
      )
      if (id === undefined) continue // there already: left as it is, its groups too
      result.exercises++
      for (const name of e.groups) {
        const group = await em.findOne(MuscleGroup, { name })
        if (group) await em.insert(ExerciseGroup, { exerciseId: id, groupId: group.id })
      }
    }

    for (const day of template?.days ?? [])
      for (const [index, entry] of day.entries.entries()) {
        const exercise = await em.findOne(Exercise, { name: entry.exercise, archived: 0 })
        if (!exercise) continue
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
