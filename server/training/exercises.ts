// The exercises: which groups they train, what Today asks per set, their timer and setting, the activity they count
// as, archived or not. When they are planned is in plan.ts, what was done in log.ts. The tables are in entities.ts, the
// routes in exercises.routes.ts. Through the ORM, as log.ts says: rows are written natively (insert, nativeUpdate,
// nativeDelete) and read with find.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { exerciseNameProblem, type Setting, type Timer, type Track } from '../../shared/training/rules.ts'
import { type Equipment, equipmentIn, equipmentText } from '../../shared/training/starter/equipment.ts'
import { neededOnceLinked, starterExercises } from '../../shared/training/starter/exercises.ts'
import { groupBy, plainRows, rowId } from '../platform/orm-types.ts'
import { DayEffort, Exercise, ExerciseGroup, Milestone, SetLog, SettingChange, SkippedExercise } from './entities.ts'
import { exercisesPlannedBefore, type Refusal, takeOutOfPlansFrom } from './plan.ts'
import { pickSetting, syncLevelUps } from './setting.ts'

/** An exercise's fields as the routes checked and converted what was sent; one left out stays as it is. */
export type ExerciseChange = {
  name: string // trimmed when it is a new one
  groupIds: number[] // all its groups
  secondaryGroupIds?: number[] // those of them that only help, never all
  measure: string
  archived: boolean
  track?: Track
  assisted?: boolean // its bands help (with track bands)
  easier?: string | null // a blank one is none
  bodyweight?: boolean
  ownEffort?: boolean
  timer?: Timer | null
  setting?: Setting | null
  restSeconds?: number | null
  countsReps?: boolean
  equipment?: Equipment[] | null // all it needs; null: not said
}

/** Whether there is such an exercise (an id no row can have names none). */
export async function hasExercise(em: EntityManager, exerciseId: number) {
  const id = rowId(exerciseId)
  return id !== undefined && !!(await em.findOne(Exercise, { id }))
}

/** Only the timer's own fields are stored. */
const pickTimer = ({ work, reps, restRep, restSet }: Timer): Timer => ({ work, reps, restRep, restSet })

const libraryIds = new Set(starterExercises.map((exercise) => exercise.id))

/** Whether id is a library exercise's in this version. */
export const isLibraryId = (id: unknown): id is string => typeof id === 'string' && libraryIds.has(id)

/** An exercise's muscle groups as the API sends them: all of them, and those that only help (never all). */
export type Muscles = { groupIds: number[]; secondaryGroupIds: number[] }

/**
 * The muscle groups of an exercise from its links. With every primary one gone (deleted, or taken off by an app from
 * before there were secondary ones) the rest are primary: an exercise is always done for something.
 */
export function musclesOf(links: { groupId: number; secondary: number }[]): Muscles {
  const secondary = links.filter((link) => link.secondary === 1)
  return { groupIds: links.map((link) => link.groupId), secondaryGroupIds: secondary.length < links.length ? secondary.map((link) => link.groupId) : [] }
}

/**
 * The muscle groups of each exercise that has any (exercise id → its groups, by id). Plain rows, not entities: entities
 * with a key of three columns take their time.
 */
export async function groupsByExercise(em: EntityManager): Promise<Map<number, Muscles>> {
  const fields = ['exerciseId', 'groupId', 'secondary'] as const
  const links = await plainRows(em, ExerciseGroup, {}, { fields: [...fields], orderBy: { groupId: 'asc', exerciseId: 'asc' } })
  return new Map([...groupBy(links, (link) => link.exerciseId)].map(([id, links]) => [id, musclesOf(links)]))
}

/** An exercise as the API sends it; used: usedExercises, false for a new one. */
function exerciseOf(row: InferEntity<typeof Exercise>, { groupIds, secondaryGroupIds }: Muscles, used = false) {
  return {
    id: row.id,
    name: row.name,
    groupIds,
    secondaryGroupIds,
    measure: row.measure,
    track: row.track,
    assisted: row.assisted === 1,
    easier: row.easier ?? null,
    archived: row.archived === 1,
    used,
    bodyweight: row.bodyweight === 1,
    ownEffort: row.ownEffort === 1,
    timer: row.timer === null || row.timer === undefined ? null : (JSON.parse(String(row.timer)) as Timer),
    setting: row.setting === null || row.setting === undefined ? null : (JSON.parse(String(row.setting)) as Setting),
    restSeconds: row.restSeconds ?? null,
    equipment: equipmentIn(row.equipment),
    countsReps: row.countsReps === 1,
    libraryId: isLibraryId(row.libraryId) ? row.libraryId : null, // (one this version doesn't know: none)
  }
}
export type ExerciseSummary = ReturnType<typeof exerciseOf>

/**
 * The links of an exercise to its groups, as given, each once (the old ones go first). Secondary ones that are none of
 * them are left out. Not given: the groups that stay keep what they are, and new ones are primary.
 */
async function setExerciseGroups(em: EntityManager, exerciseId: number, groupIds: number[], secondaryGroupIds?: number[]): Promise<Muscles> {
  const secondary = new Set((secondaryGroupIds ?? (await exerciseMuscles(em, exerciseId)).secondaryGroupIds).map(String))
  const links = groupIds.map((groupId) => ({ groupId, secondary: secondary.has(String(groupId)) ? 1 : 0 }))
  const muscles = musclesOf(links)
  const only = new Set(muscles.secondaryGroupIds)
  await em.nativeDelete(ExerciseGroup, { exerciseId })
  for (const groupId of new Map(groupIds.map((id) => [String(id), id])).values())
    await em.insert(ExerciseGroup, { exerciseId, groupId, secondary: only.has(groupId) ? 1 : 0 })
  return muscles
}

/** One exercise's muscle groups, by id (plain rows: read again after they changed). */
const exerciseMuscles = async (em: EntityManager, exerciseId: number) =>
  musclesOf(await plainRows(em, ExerciseGroup, { exerciseId }, { fields: ['groupId', 'secondary'], orderBy: { groupId: 'asc' } }))

/**
 * The exercises (ids) deleting would take something of: a set done, a day skipped, an effort, a milestone, a setting's
 * value, or a place in a plan that has ended. Only being planned now, or added to a day without a set, is no use yet.
 */
async function usedExercises(em: EntityManager, today: string) {
  const only = { fields: ['exerciseId' as const], distinct: true }
  const rows = [
    await plainRows(em, SetLog, { setsDone: { $gt: 0 } }, only),
    await plainRows(em, SkippedExercise, {}, only),
    await plainRows(em, DayEffort, {}, only), // (0, the rest's, is no exercise)
    await plainRows(em, Milestone, { exerciseId: { $ne: null } }, only),
    await plainRows(em, SettingChange, {}, only),
  ]
  return new Set([...rows.flat().map(({ exerciseId }) => exerciseId), ...(await exercisesPlannedBefore(em, today))])
}

/** Every exercise, archived ones too, by id; its groups by id, and whether it was ever used (usedExercises). */
export async function exercisesOf(em: EntityManager, today: string): Promise<ExerciseSummary[]> {
  const exercises = await em.find(Exercise, {}, { orderBy: { id: 'asc' } })
  const links = await em.find(ExerciseGroup, {}, { orderBy: { groupId: 'asc', exerciseId: 'asc' } })
  const used = await usedExercises(em, today)
  return exercises.map((exercise) => exerciseOf(exercise, musclesOf(links.filter((link) => link.exerciseId === exercise.id)), used.has(exercise.id)))
}

/**
 * A new exercise of this name with its groups. One transaction: a group that can't be linked (none of that id, another
 * person's) leaves no exercise behind, so asking again with the groups put right makes it.
 */
export async function addExercise(
  em: EntityManager,
  { name, groupIds, secondaryGroupIds = [], equipment = null }: Pick<ExerciseChange, 'name' | 'groupIds' | 'secondaryGroupIds' | 'equipment'>,
): Promise<ExerciseSummary> {
  const { id, muscles } = await em.transactional(async (em) => {
    const id = Number(await em.insert(Exercise, { name, equipment: equipment && equipmentText(equipment) }))
    return { id, muscles: await setExerciseGroups(em, id, groupIds, secondaryGroupIds) }
  })
  return exerciseOf((await em.findOne(Exercise, { id }))!, muscles)
}

/** What a copy of an exercise takes over, beside its muscle groups: all but its name and whether it is archived. */
const copiedColumns = [
  'measure',
  'track',
  'assisted',
  'easier',
  'activityCode',
  'minutesPerSet',
  'bodyweight',
  'ownEffort',
  'timer',
  'setting',
  'restSeconds',
  'countsReps',
  'libraryId',
  'equipment',
] as const

/**
 * A new exercise like the one of id, under another name: its groups, what Today asks per set, the easier variation, the
 * activity it counts as and its minutes, % of body weight, own effort, timer, rest, what its setting is called and
 * whether it counts reps in the time, what it needs, and the library exercise it is. Not its plan entries, logged sets, setting values
 * or milestones. One transaction.
 */
export async function copyExercise(em: EntityManager, id: unknown, name: string): Promise<ExerciseSummary | Refusal<'no such exercise'>> {
  const from = rowId(id)
  const original = from === undefined ? null : await em.findOne(Exercise, { id: from })
  if (!original) return { refused: 'no such exercise' }
  const copy = await em.transactional(async (em) => {
    const settings = Object.fromEntries(copiedColumns.map((column) => [column, original[column]])) as Pick<typeof original, (typeof copiedColumns)[number]>
    const id = Number(await em.insert(Exercise, { name, ...settings }))
    const { groupIds, secondaryGroupIds } = await exerciseMuscles(em, original.id)
    await setExerciseGroups(em, id, groupIds, secondaryGroupIds)
    return id
  })
  return exerciseOf((await em.findOne(Exercise, { id: copy }))!, await exerciseMuscles(em, copy))
}

/** The columns a change writes: those of the fields left out are not in it. */
const columnsOf = ({
  name,
  measure,
  archived,
  track,
  assisted,
  easier,
  bodyweight,
  ownEffort,
  timer,
  setting,
  restSeconds,
  countsReps,
  equipment,
}: ExerciseChange) => ({
  name,
  measure,
  archived: archived ? 1 : 0,
  ...(track !== undefined ? { track } : {}),
  ...(assisted !== undefined ? { assisted: assisted ? 1 : 0 } : {}),
  ...(easier !== undefined ? { easier: easier?.trim() || null } : {}),
  ...(bodyweight !== undefined ? { bodyweight: bodyweight ? 1 : 0 } : {}),
  ...(ownEffort !== undefined ? { ownEffort: ownEffort ? 1 : 0 } : {}),
  ...(timer !== undefined ? { timer: timer && JSON.stringify(pickTimer(timer)) } : {}),
  ...(setting !== undefined ? { setting: setting && JSON.stringify(pickSetting(setting)) } : {}),
  ...(restSeconds !== undefined ? { restSeconds } : {}),
  ...(countsReps !== undefined ? { countsReps: countsReps ? 1 : 0 } : {}),
  ...(equipment !== undefined ? { equipment: equipment && equipmentText(equipment) } : {}),
})

/**
 * Changes an exercise and its groups; its level-ups follow a setting renamed, turned around or removed, and an archived
 * one leaves the plan of today and later ones (earlier plans and its logged sets keep it). One transaction: a refused
 * part (a group deleted meanwhile) leaves the exercise as it was, name and groups. A new name is trimmed and keeps to
 * the limit (exerciseNameProblem); the name it has may stay, also one stored before there was a limit.
 */
export async function changeExercise(
  em: EntityManager,
  id: unknown,
  change: ExerciseChange,
  today: string,
): Promise<ExerciseSummary | Refusal<'no such exercise'> | { refused: 'name'; problem: 'blank' | 'long' }> {
  return em.transactional(async (em) => {
    const row = rowId(id)
    // (its name alone, as a plain row: read as an entity it would hide what the update changes)
    const [before] = row === undefined ? [] : await plainRows(em, Exercise, { id: row }, { fields: ['name'] })
    if (row === undefined || !before) return { refused: 'no such exercise' } as const
    const renamed = change.name !== before.name
    const problem = renamed && exerciseNameProblem(change.name)
    if (problem) return { refused: 'name', problem } as const
    const changed = await em.nativeUpdate(Exercise, { id: row }, columnsOf(renamed ? { ...change, name: change.name.trim() } : change))
    if (!changed) return { refused: 'no such exercise' } as const // (deleted since it was read, on Postgres)
    const muscles = await setExerciseGroups(em, row, change.groupIds, change.secondaryGroupIds)
    const changedRow = (await em.findOne(Exercise, { id: row }))! // as it is now: first read here
    if (change.setting !== undefined) await syncLevelUps(em, row)
    if (change.archived) await takeOutOfPlansFrom(em, row, today)
    return exerciseOf(changedRow, muscles, (await usedExercises(em, today)).has(row))
  })
}

/**
 * Links an exercise to the library exercise it is, or to none (null). What it needs is filled in from the library while
 * it is not said, and goes with the link again while it is still that (neededOnceLinked); nothing else of it changes.
 */
export async function linkExercise(
  em: EntityManager,
  id: unknown,
  libraryId: string | null,
  today: string,
): Promise<ExerciseSummary | Refusal<'no such exercise'>> {
  const row = rowId(id)
  return em.transactional(async (em) => {
    if (row === undefined) return { refused: 'no such exercise' } as const
    // (not kept by the em: the exercise answered is read after the change)
    const before = await em.findOne(Exercise, { id: row }, { disableIdentityMap: true })
    if (!before) return { refused: 'no such exercise' } as const
    const needs = neededOnceLinked({ equipment: equipmentIn(before.equipment), libraryId: before.libraryId }, libraryId)
    await em.nativeUpdate(Exercise, { id: row }, { libraryId, equipment: needs && equipmentText(needs) })
    return exerciseOf((await em.findOne(Exercise, { id: row }))!, await exerciseMuscles(em, row), (await usedExercises(em, today)).has(row))
  })
}

/** Takes an exercise out of the archive, as it was; the plan entries that went with archiving it stay gone. */
export async function restoreExercise(em: EntityManager, id: number) {
  await em.nativeUpdate(Exercise, { id }, { archived: 0 })
}

/**
 * Deletes an exercise; its groups, plan entries and logged sets go with it (ON DELETE CASCADE). One transaction.
 * unusedOn: only while it is unused on that day (usedExercises), as the person was told that nothing is lost.
 */
export async function deleteExercise(em: EntityManager, id: unknown, unusedOn?: string): Promise<'deleted' | 'used'> {
  const row = rowId(id) // one no row can have deletes nothing, as SQLite found nothing
  if (row === undefined) return 'deleted'
  return em.transactional(async (em) => {
    if (unusedOn && (await usedExercises(em, unusedOn)).has(row)) return 'used'
    await em.nativeDelete(DayEffort, { exerciseId: row }) // its own effort (0 is the rest's)
    await em.nativeDelete(Exercise, { id: row })
    return 'deleted'
  })
}

/** Each exercise's activity, by id: the code its sets count as (null: not counted) and the minutes per set. */
export async function exerciseActivities(em: EntityManager) {
  const exercises = await em.find(Exercise, {}, { orderBy: { id: 'asc' } })
  return exercises.map(({ id, activityCode, minutesPerSet }) => ({ id, activityCode, minutesPerSet }))
}

/** Sets the activity an exercise's sets count as and its minutes per set; an id no exercise has changes nothing. */
export async function setExerciseActivity(em: EntityManager, id: number, activityCode: string | null, minutesPerSet: number) {
  await em.nativeUpdate(Exercise, { id }, { activityCode, minutesPerSet })
}

/** Whether an exercise or a logged set is stored. */
export async function hasExercisesOrSets(em: EntityManager) {
  return (await em.find(Exercise, {}, { limit: 1 })).length > 0 || (await em.find(SetLog, {}, { limit: 1 })).length > 0
}
