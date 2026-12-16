// Adds starter content (groups.ts, exercises.ts, templates.ts) as ordinary rows: by name, never changing a row that is
// there already (a same-named exercise keeps its settings and groups), so adding twice changes nothing the second time.
// Used by the wizard (a template), an empty Plan (a template) and Exercises (from the library, the standard groups).
import type { DatabaseSync } from 'node:sqlite'
import { localDate } from '../dates.ts'
import { inTransaction } from '../transaction.ts'
import { planIdOn } from '../training/plan.ts'
import { starterExercises, type StarterExercise } from './exercises.ts'
import { starterGroups } from './groups.ts'
import { starterTemplates, type TemplateId } from './templates.ts'

export type StarterRequest = {
  template?: TemplateId // all groups, its exercises, and its days into today's plan
  library?: boolean // all groups and the whole library
  exercises?: string[] // these library exercises and the groups they train
  groups?: boolean // the standard groups
}

export type StarterResult = { groups: number; exercises: number; entries: number } // how many rows were added

export class PlanNotEmpty extends Error {}

const libraryByName = new Map(starterExercises.map((exercise) => [exercise.name, exercise]))

export const isLibraryExercise = (name: unknown) => typeof name === 'string' && libraryByName.has(name)

/** The exercises a template's days use, each once, in order of first use. */
export function templateExercises(id: TemplateId): StarterExercise[] {
  const template = starterTemplates.find((t) => t.id === id)!
  const names = new Set(template.days.flatMap((day) => day.entries.map((entry) => entry.exercise)))
  return [...names].map((name) => libraryByName.get(name)!)
}

/**
 * Adds what was asked for in one transaction. Plan entries only go into the plan that applies today, and only while it
 * has none: otherwise PlanNotEmpty is thrown before anything is added.
 */
export function addStarter(db: DatabaseSync, request: StarterRequest): StarterResult {
  const template = request.template ? starterTemplates.find((t) => t.id === request.template)! : undefined
  const exercises = new Map<string, StarterExercise>()
  for (const exercise of template ? templateExercises(template.id) : []) exercises.set(exercise.name, exercise)
  for (const exercise of request.library ? starterExercises : []) exercises.set(exercise.name, exercise)
  for (const name of request.exercises ?? []) exercises.set(name, libraryByName.get(name)!)
  const allGroups = !!(template || request.library || request.groups)
  const groups = allGroups ? [...starterGroups] : [...new Set([...exercises.values()].flatMap((e) => e.groups))]

  return inTransaction(db, () => {
    const planId = planIdOn(db, localDate())
    if (template?.days.length && db.prepare('SELECT 1 FROM plan_entries WHERE plan_id = ?').get(planId))
      throw new PlanNotEmpty("Today's plan has entries already. A starter plan only goes into an empty one.")

    const insertGroup = db.prepare('INSERT INTO muscle_groups (name) VALUES (?) ON CONFLICT (name) DO NOTHING')
    const result: StarterResult = { groups: 0, exercises: 0, entries: 0 }
    for (const name of groups) result.groups += Number(insertGroup.run(name).changes)

    const insertExercise = db.prepare(
      `INSERT INTO exercises (name, measure, track, easier, bodyweight, own_effort, activity_code, minutes_per_set)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (name) DO NOTHING`,
    )
    const link = db.prepare(
      'INSERT INTO exercise_groups (exercise_id, group_id) SELECT ?, id FROM muscle_groups WHERE name = ?',
    )
    for (const e of exercises.values()) {
      const { changes, lastInsertRowid } = insertExercise.run(
        e.name,
        e.measure ?? 'reps',
        e.track,
        e.easier ?? null,
        e.bodyweight ? 1 : 0,
        e.ownEffort ? 1 : 0,
        e.activityCode,
        e.minutesPerSet,
      )
      if (!changes) continue // there already: left as it is, its groups too
      result.exercises++
      for (const group of e.groups) link.run(Number(lastInsertRowid), group)
    }

    const insertEntry = db.prepare(
      `INSERT INTO plan_entries (plan_id, weekday, position, exercise_id, sets, reps, notes, optional)
       SELECT ?, ?, ?, id, ?, ?, ?, ? FROM exercises WHERE name = ? AND archived = 0`,
    )
    for (const day of template?.days ?? [])
      day.entries.forEach((entry, index) => {
        const { changes } = insertEntry.run(
          planId,
          day.weekday,
          index + 1,
          entry.sets,
          entry.reps,
          entry.notes ?? '',
          entry.optional ? 1 : 0,
          entry.exercise,
        )
        result.entries += Number(changes)
      })
    return result
  })
}
