// Moving to a step of a skill, up or back (POST /api/skills/:id/step; GET: what it would do): its exercise takes the place of the old step's in
// the usual plan, from today on, or is put on days of its own. Past days keep what they were planned with: they are
// worked out from the plan each time (asks.ts), so a plan that started before is not changed but split.
// The rules are docs/reference/how-it-counts.md, "Skills"; a change of the plan by hand is plan.ts's.
import type { EntityManager } from '@mikro-orm/core'
import { addDays, localDate } from '../../shared/dates.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { goOnWith, type PreviewDay, type StepMoved, type StepPreview } from '../../shared/training/skills/answers.ts'
import type { Skill, SkillStep } from '../../shared/training/skills/skills.ts'
import { plannedReps } from '../../shared/training/skills/standing.ts'
import { plainRows } from '../platform/orm-types.ts'
import { inTurn } from '../platform/owner.ts'
import { Exercise, SetLog, SkippedExercise } from './entities.ts'
import { linkExercise, restoreExercise } from './exercises.ts'
import { addEntry, changeEntry, changePlan, deleteEntry, entriesOf, holidaysOf, type PlanEntryApart, type PlanRow, splitPlan, usualPlansFrom } from './plan.ts'
import { addFromLibrary, libraryEntry, namedAs, type Own } from './starter.ts'

/** The step to go to, and the one it takes the place of or the weekdays (1–7) to put it on. */
export type StepMove = { to: SkillStep } & ({ from: SkillStep } | { weekdays: number[] })

/** Why nothing was moved: neither step is in the plan, so there is no place for the new one. Nothing was written. */
export type NoStepPlanned = { refused: 'no step planned'; from: SkillStep; to: SkillStep }

/** A plan with its week. */
type Week = PlanRow & { entries: PlanEntryApart[] }

/** The usual plan in force on a date and the later ones, each with its week. */
async function weeksFrom(em: EntityManager, date: string): Promise<Week[]> {
  const weeks: Week[] = []
  for (const plan of await usualPlansFrom(em, date)) weeks.push({ ...plan, entries: (await entriesOf(em, { planId: plan.id })) as PlanEntryApart[] })
  return weeks
}

/** The person's exercises linked to a library one, archived ones too, by id. */
async function linkedTo(em: EntityManager, { exercise: libraryId }: SkillStep) {
  const rows = await plainRows(em, Exercise, { libraryId }, { fields: ['id', 'archived', 'track', 'measure'], orderBy: { id: 'asc' } })
  return rows.map((row) => ({ ...row, libraryId }))
}

const idsOf = (rows: { id: number }[]) => rows.map(({ id }) => id)

/** Whether a plan has any of these exercises. */
const has = (exerciseIds: number[], { entries }: Week) => entries.some((entry) => exerciseIds.includes(entry.exerciseId))

/** Whether any of these exercises has sets on a date, or was left out on purpose then: skipped, or another done instead. */
const isSettledOn = async (em: EntityManager, exerciseIds: number[], date: string) =>
  (await em.count(SetLog, { exerciseId: { $in: exerciseIds }, date, setsDone: { $gt: 0 } })) > 0 ||
  (await em.count(SkippedExercise, { exerciseId: { $in: exerciseIds }, date })) > 0

/**
 * The person's exercise to move to: the one the skill's page shows (goOnWith), else an archived one, else one that only
 * has the step's name; undefined: none yet. steps: every one of theirs that is the step.
 */
async function ownOf(em: EntityManager, step: SkillStep, weeks: Week[]) {
  const linked = await linkedTo(em, step)
  const isPlanned = ({ id }: { id: number }) => weeks.some((week) => has([id], week))
  const active = linked.filter(({ archived }) => !archived)
  const own = goOnWith(active, isPlanned) ?? goOnWith(linked, isPlanned) ?? (await namedAs(em, step.exercise))
  return { own, steps: idsOf(linked.length || !own ? linked : [own]) }
}

/**
 * Makes a step the person's: an archived exercise is restored, one that only has its name linked to it (or the app would
 * not know it for the step), and one they don't have added as from the library.
 */
async function makeTheirs(em: EntityManager, step: SkillStep, own: Pick<Own, 'id' | 'archived' | 'libraryId'> | undefined, today: string) {
  const { id, archived, libraryId } = own ?? (await addFromLibrary(em, step.exercise))
  if (libraryId !== step.exercise) await linkExercise(em, id, step.exercise, today)
  if (archived) await restoreExercise(em, id)
  return id
}

/** What a move changes in a plan's week: entries that get the new step, ones that go, and days that get a new entry. */
type WeekChange = { take: PlanEntryApart[]; drop: PlanEntryApart[]; add: number[] }

/** A day has the new step once: where it is already the old step's entry goes, as does a second one of a day. */
function changeOf({ entries }: Week, from: number[], to: number[], weekdays: number[]): WeekChange {
  const hasTo = (weekday: number) => entries.some((entry) => entry.weekday === weekday && to.includes(entry.exerciseId))
  const old = entries.filter((entry) => from.includes(entry.exerciseId))
  const take = old.filter((entry) => !hasTo(entry.weekday) && old.find(({ weekday }) => weekday === entry.weekday) === entry)
  return {
    take,
    drop: old.filter((entry) => !take.includes(entry)),
    add: weekdays.filter((weekday) => !hasTo(weekday)),
  }
}

const isChange = ({ take, drop, add }: WeekChange) => take.length + drop.length + add.length > 0

/** The note of a plan a move started: what changed in it, "Front lever: Advanced tuck front lever"; the goal's name alone. */
const noteOf = (skill: Skill, step: SkillStep) => [...new Set([skill.goal, step.exercise])].map((id) => libraryEntry(id).name).join(': ')

/** The reps an entry of a step is planned with (plannedReps). */
const repsOf = ({ exercise, target }: SkillStep) => plannedReps(target, libraryEntry(exercise).measure ?? 'reps')

/**
 * What a move goes by, only read: from when it is in force, the plans from then on (the one in force and the later ones),
 * the exercises that are the old step and the new one, and whether the old one is planned, so that the new one can take
 * its place. Today's plan stays right when the old step is done today, skipped or swapped out: then it is from tomorrow on.
 */
async function workOut(em: EntityManager, to: SkillStep, from: SkillStep | undefined, today: string) {
  const old = from ? idsOf(await linkedTo(em, from)) : []
  const startsOn = (await isSettledOn(em, old, today)) ? addDays(today, 1) : today
  const holidayUntil = holidayOn(await holidaysOf(em), startsOn)?.endsOn ?? null
  const weeks = await weeksFrom(em, startsOn)
  return { startsOn, holidayUntil, weeks, old, ...(await ownOf(em, to, weeks)), isPlanned: weeks.some((week) => has(old, week)) }
}

/**
 * What moveStep would do now, worked out by the same functions; nothing is written. Where the old step isn't planned
 * the new one goes on weekdays, whatever is logged of the old one today.
 */
export async function previewStep(em: EntityManager, to: SkillStep, from: SkillStep | undefined, today = localDate()): Promise<StepPreview> {
  const { startsOn, holidayUntil, weeks, old, steps, isPlanned } = await workOut(em, to, from, today)
  if (from && !isPlanned) return previewStep(em, to, undefined, today)
  const days = weeks.flatMap((week, index) => {
    const { take, drop } = changeOf(week, old, steps, [])
    const plan = index === 0 ? null : week.startsOn
    return [...new Set([...take, ...drop].map(({ weekday }) => weekday))].sort().map((weekday): PreviewDay => {
      const taken = take.find((entry) => entry.weekday === weekday)
      if (taken) return { plan, weekday, sets: taken.sets, reps: repsOf(to), isThere: false }
      const { sets, reps } = week.entries.find((entry) => entry.weekday === weekday && steps.includes(entry.exerciseId))!
      return { plan, weekday, sets, reps, isThere: true }
    })
  })
  const isTaken = (weekday: number) => weeks.every((week) => !isChange(changeOf(week, [], steps, [weekday])))
  return { replaces: isPlanned, startsOn, holidayUntil, days, taken: isPlanned ? [] : [1, 2, 3, 4, 5, 6, 7].filter(isTaken) }
}

/** Lays a move over a plan's week. The note a move gave the plan follows it to the new step; any other is the person's. */
async function changeWeek(em: EntityManager, skill: Skill, move: StepMove, week: Week, change: WeekChange, exerciseId: number, today: string) {
  const { to } = move
  const reps = repsOf(to)
  for (const { id, weekday, sets, notes, optional } of change.take)
    await changeEntry(em, id, { weekday, exerciseId, sets, reps, notes, optional: optional === 1, minutes: null })
  for (const { id } of change.drop) await deleteEntry(em, id)
  for (const weekday of change.add)
    await addEntry(em, { planId: week.id }, { weekday, exerciseId, sets: String(to.target.sets), reps, notes: '', optional: false, minutes: null })
  if ('from' in move && isChange(change) && week.note === noteOf(skill, move.from)) await changePlan(em, week.id, { note: noteOf(skill, to) }, today)
}

/**
 * Moves the plan to a step, from today on; from tomorrow when the old step is done today, skipped or swapped out, for which
 * today's plan then stays right. Past days are never planned anew: the usual plan in force on that day, when it started before
 * it, is split there (splitPlan), and the copy changed, with a note. A plan that starts on that day itself is changed in
 * place, as is every later one (and the first of all, which applies to the days before it too). An
 * entry keeps its sets, notes, place and optional; its reps are the new step's (plannedReps), its minutes none. Holidays
 * keep their own week. Asked again, it changes nothing. One transaction, one move at a
 * time (inTurn): whatever fails leaves all as it was.
 */
export async function moveStep(em: EntityManager, skill: Skill, move: StepMove, today = localDate()): Promise<StepMoved | NoStepPlanned> {
  return inTurn(em, async (em) => {
    const from = 'from' in move ? move.from : undefined
    const { startsOn, holidayUntil, weeks, old, own, steps, isPlanned } = await workOut(em, move.to, from, today)
    /** The answer: the first plan with the step, from when it is in force (the first of all is by startsOn). */
    const movedTo = (exerciseId: number, weeks: Week[]): StepMoved => {
      const at = weeks.findIndex((week) => has([...steps, exerciseId], week))
      return { exerciseId, planId: weeks[at].id, startsOn: at === 0 ? startsOn : weeks[at].startsOn, holidayUntil }
    }

    if (from && !isPlanned) {
      // Moved already? (One that only has the step's name is none a move left.)
      const isMoved = own?.libraryId === move.to.exercise && weeks.some((week) => has([own.id], week))
      return isMoved ? movedTo(own.id, weeks) : { refused: 'no step planned', from, to: move.to }
    }

    const exerciseId = await makeTheirs(em, move.to, own, today)
    const weekdays = 'weekdays' in move ? [...new Set(move.weekdays)] : []
    const changeIn = (week: Week) => changeOf(week, old, steps, weekdays)
    const isSplit = weeks[0].startsOn < startsOn && isChange(changeIn(weeks[0]))
    if (isSplit) await splitPlan(em, { startsOn, note: noteOf(skill, move.to) })
    for (const week of isSplit ? await weeksFrom(em, startsOn) : weeks) await changeWeek(em, skill, move, week, changeIn(week), exerciseId, today)
    return movedTo(exerciseId, await weeksFrom(em, startsOn))
  })
}
