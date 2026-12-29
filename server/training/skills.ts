// The skills one can follow (shared/training/skills/): which ones a person follows (their setting `skills`), and how far
// they are in each. That is worked out from what they logged and plan each time it is asked; nothing of it is stored.
// Here is only what is read for it: the rules are docs/reference/how-it-counts.md, "Skills". The routes are in
// skills.routes.ts.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { addDays, localDate } from '../../shared/dates.ts'
import {
  exercisesOf,
  type OwnExercise,
  skillDetail,
  type SkillDetail,
  type SkillInputs,
  skillSummary,
  type SkillSummary,
} from '../../shared/training/skills/answers.ts'
import { skillOf } from '../../shared/training/skills/graph.ts'
import type { JudgedExercise } from '../../shared/training/skills/sessions.ts'
import { type Skill, skills } from '../../shared/training/skills/skills.ts'
import { dayExercisesOf, type DaySkill, daySkill } from '../../shared/training/skills/standing.ts'
import type { StallSession } from '../../shared/training/stall.ts'
import { loadWeightLog, type WeightLog } from '../body/index.ts'
import { groupBy, plainRows } from '../platform/orm-types.ts'
import { inTurn } from '../platform/owner.ts'
import { getSetting, setSetting } from '../settings/index.ts'
import { Exercise, PlanEntry, SetLog } from './entities.ts'
import { type Calendar, calendarOf, type Holiday, keptApart, planIdIn, usualPlansIn } from './plan.ts'
import { recordSetsOf } from './records.ts'
import { loggingOf, sessionsOf, skippedIn } from './stall.ts'

/** The ids of the skills followed, as stored: also those only a newer version knows. */
async function storedSkills(em: EntityManager): Promise<string[]> {
  const stored = await getSetting<unknown>(em, 'skills')
  return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []
}

/** The ids of the skills followed that this version knows. */
const followedSkills = async (em: EntityManager) => (await storedSkills(em)).filter(skillOf)

/** Follows a skill, or no longer (follow false). Asked again, it changes nothing; ids this version doesn't know stay. */
export async function followSkill(em: EntityManager, { id }: Skill, follow: boolean) {
  await inTurn(em, async (em) => {
    const stored = await storedSkills(em)
    if (stored.includes(id) === follow) return
    await setSetting(em, 'skills', follow ? [...stored, id] : stored.filter((other) => other !== id))
  })
}

/** An exercise as the rules of the skills take it. */
const judged = (exercise: InferEntity<typeof Exercise>): JudgedExercise => ({
  ...loggingOf(exercise),
  id: exercise.id,
  libraryId: exercise.libraryId ?? null,
  measure: exercise.measure,
})

/** The dates before `before` each of these exercises was done on, by its id, oldest first. */
async function doneBefore(em: EntityManager, exerciseIds: number[], before: string) {
  const where = { exerciseId: { $in: exerciseIds }, date: { $lt: before }, setsDone: { $gt: 0 } }
  const rows = await plainRows(em, SetLog, where, { fields: ['date', 'exerciseId'], orderBy: { date: 'asc' } })
  return groupBy(rows, (row) => row.exerciseId)
}

/**
 * The person's exercises linked to these library ones, with what was logged of each before a date; all read at once,
 * however many sessions there are. A function of the kind asked for: what a holiday keeps apart, or the rest, the usual
 * progression.
 */
async function ownExercises(em: EntityManager, libraryIds: string[], before: string, holidays: Holiday[], weights: WeightLog) {
  const exercises = await em.find(Exercise, { libraryId: { $in: libraryIds } }, { orderBy: { id: 'asc' } })
  const ids = exercises.map((exercise) => exercise.id)
  const setsOf = await recordSetsOf(em, ids, before)
  const doneOn = await doneBefore(em, ids, before)
  const skippedOn = await skippedIn(em, ids)
  return (apart: boolean): OwnExercise[] =>
    exercises.map((exercise) => {
      const { id } = exercise
      const sets = setsOf.get(id)!
      const isAsked = ({ date }: { date: string }) => keptApart(holidays, date, id) === apart
      return {
        ...judged(exercise),
        archived: exercise.archived === 1,
        sessions: sessionsOf(sets, loggingOf(exercise), weights, skippedOn(id)).filter(isAsked),
        milestones: sets.filter(({ milestoneId }) => milestoneId !== null),
        doneOn: (doneOn.get(id) ?? []).filter(isAsked).map(({ date }) => date),
      }
    })
}

/**
 * What the answers about these skills go by. The plan is the usual one in force tomorrow, so a step moved to after
 * today's sets (in the plan from tomorrow on) is the one planned already.
 */
async function inputsOf(em: EntityManager, asked: Skill[], today: string): Promise<(skill: Skill) => SkillInputs> {
  const followed = await followedSkills(em)
  const { plans, holidays } = await calendarOf(em)
  const own = (await ownExercises(em, [...new Set(asked.flatMap(exercisesOf))], addDays(today, 1), holidays, await loadWeightLog(em)))(false)
  const planId = planIdIn({ plans, holidays: [] }, addDays(today, 1))
  const exerciseId = { $in: own.map(({ id }) => id) }
  const planned = await plainRows(em, PlanEntry, { planId, exerciseId }, { fields: ['exerciseId', 'weekday'] })
  return (skill) => ({ own, planned, followed: followed.includes(skill.id), on: today })
}

/** An entry of the Training day: as planned (empty: an extra), its exercise's sessions before the date, kept apart or not. */
type StepEntry = { sets: string; reps: string; sessions: StallSession[]; apart: boolean }

/**
 * What the Training day says of these exercises as steps of the skills followed: a function of an exercise and its
 * entry, null when it is no such step. Planned is what the plan in force on the date holds, a holiday's too, and the usual
 * plan then with every later one: what somebody moved to already is not offered again. Every usual plan is read, as they
 * say when a step was planned. What was logged of the steps is of the entry's kind, kept apart by a holiday or not, as its
 * sessions are; a goal reached at home counts for one kept apart too. Read at once, and only the setting without any step.
 */
export async function skillsOn(em: EntityManager, date: string, calendar: Calendar, weights: WeightLog, exercises: InferEntity<typeof Exercise>[]) {
  const followed = await followedSkills(em)
  const asked = skills.filter(({ id, steps }) => followed.includes(id) && steps.some((step) => exercises.some(({ libraryId }) => libraryId === step.exercise)))
  if (!asked.length) return () => null

  const onDay = exercises.map(({ libraryId }) => libraryId)
  const libraryIds = [...new Set(asked.flatMap((skill) => dayExercisesOf(skill, onDay)))]
  const ownOf = await ownExercises(em, libraryIds, date, calendar.holidays, weights)
  const own = { usual: ownOf(false), apart: ownOf(true) }
  const all = [...own.usual, ...own.apart]
  const libraryIdOf = new Map(own.usual.map(({ id, libraryId }) => [id, libraryId!]))
  const inForce = planIdIn(calendar, date)!
  const planId = { $in: [inForce, ...calendar.plans.map(({ id }) => id)] }
  const entries = await plainRows(em, PlanEntry, { planId, exerciseId: { $in: [...libraryIdOf.keys()] } }, { fields: ['planId', 'exerciseId'] })
  const stepsIn = (id: number) => entries.filter((entry) => entry.planId === id).map(({ exerciseId }) => libraryIdOf.get(exerciseId)!)
  const planned = [inForce, ...usualPlansIn(calendar.plans, date).map(({ id }) => id)].flatMap(stepsIn)
  const plans = calendar.plans.map(({ id, startsOn }) => ({ startsOn, exercises: stepsIn(id) }))
  return (exercise: InferEntity<typeof Exercise>, { sets, reps, sessions, apart }: StepEntry): DaySkill | null =>
    daySkill(judged(exercise), { date, sets, reps, sessions, followed, planned, plans, own: apart ? own.apart : own.usual, known: apart ? all : own.usual })
}

/** Every skill there is, in order: followed or not, and the step the person is on. */
export async function skillsOf(em: EntityManager, today = localDate()): Promise<SkillSummary[]> {
  const inputs = await inputsOf(em, skills, today)
  return skills.map((skill) => skillSummary(skill, inputs(skill)))
}

/** One skill with its steps, needs and the way so far. */
export async function skillAsked(em: EntityManager, skill: Skill, today = localDate()): Promise<SkillDetail> {
  return skillDetail(skill, (await inputsOf(em, [skill], today))(skill))
}
