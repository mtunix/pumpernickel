// Personal records and milestones. A milestone is something reached, entered by hand: a set (an exercise with reps or
// seconds and/or kg, e.g. a max pull from before the app) or just a note ("First 7A boulder"). An exercise's personal
// record is its best set (rules.ts: the harder setting for exercises with one, then heaviest, then most reps), from
// logged sets and milestones together. A set or milestone counts at the setting in effect on its date.
import type { Express, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { isDate } from '../dates.ts'
import { requestEm } from '../request-em.ts'
import { unitsOf } from '../settings.ts'
import { weightUnit, type UnitSystem } from '../units.ts'
import { weightLogSync } from '../weight.ts'
import { beats, bestOf, isKg, isReps, type Setting, type SetValues } from './rules.ts'
import { settingAt, settingOf } from './setting.ts'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType, RealType } from '../orm-types.ts'
import { Exercise } from './plan.ts'

/** A milestone: a record set by hand or by a harder setting (levelUp), or a note not about one exercise. */
export const Milestone = defineEntity({
  name: 'Milestone',
  tableName: 'milestones',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    // NULL: not about one exercise, the note says what.
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').nullable().deleteRule('cascade').updateRule('no action'),
    reps: p.integer().nullable(), // or seconds, see exercises.measure
    weightKg: p.type(RealType).nullable(),
    note: p.text().default(''),
    levelUp: p.type(FlagType).default(0), // 1: made from a harder setting (training/setting.ts)
  },
})

export const recordTables = ['milestones']

type Milestone = { id: number; date: string; exerciseId: number | null; reps: number | null; weightKg: number | null; note: string }

/** A set that counts for records: a logged set or a milestone (milestoneId). */
type RecordSet = SetValues & { date: string; milestoneId: number | null; setting: number | null }

const milestoneColumns = 'id, date, exercise_id AS exerciseId, reps, weight_kg AS weightKg, note'

/** The logged sets and milestones of an exercise with something noted, oldest first, before `before` if given. */
function recordSets(db: DatabaseSync, exerciseId: number, before = '9999-12-31') {
  return db
    .prepare(
      `SELECT date, reps, weight_kg AS weightKg, easier_reps AS easierReps, timed_reps AS timedReps, NULL AS milestoneId,
              ${settingAt('d.exercise_id', 'd.date')} AS setting
       FROM set_details d
       WHERE exercise_id = ? AND date < ?
         AND (reps IS NOT NULL OR weight_kg IS NOT NULL OR easier_reps IS NOT NULL OR timed_reps IS NOT NULL)
       UNION ALL
       SELECT date, reps, weight_kg AS weightKg, NULL AS easierReps, NULL AS timedReps, id AS milestoneId,
              ${settingAt('m.exercise_id', 'm.date')} AS setting
       FROM milestones m
       WHERE exercise_id = ? AND date < ? AND (reps IS NOT NULL OR weight_kg IS NOT NULL)
       ORDER BY date, milestoneId DESC`,
    )
    .all(exerciseId, before, exerciseId, before) as RecordSet[]
}

/** The personal record of an exercise before date (logged sets and milestones), to beat on that date. */
export function recordBefore(db: DatabaseSync, exerciseId: number, date: string) {
  const best = bestOf(recordSets(db, exerciseId, date), settingOf(db, exerciseId)?.harder ?? null)
  return (
    best && {
      date: best.date,
      reps: best.reps,
      weightKg: best.weightKg,
      easierReps: best.easierReps,
      timedReps: best.timedReps,
      setting: best.setting,
    }
  )
}

/** Each day's best that beat everything before it, oldest first: how the record of an exercise went up. */
export function recordSteps(sets: RecordSet[], harder: Setting['harder'] | null = null) {
  const steps: RecordSet[] = []
  for (const date of new Set(sets.map((set) => set.date))) {
    const dayBest = bestOf(sets.filter((set) => set.date === date), harder)
    if (dayBest && (!steps.length || beats(dayBest, steps.at(-1)!, harder))) steps.push(dayBest)
  }
  return steps
}

function milestoneFrom(body: Record<string, unknown> | undefined, units: UnitSystem) {
  const { date, exerciseId = null, reps = null, weightKg = null, note = '' } = body ?? {}
  if (!isDate(date)) return { error: 'The date is YYYY-MM-DD.' }
  if (exerciseId !== null && !Number.isInteger(exerciseId)) return { error: 'exerciseId is a number or null.' }
  if (!isReps(reps) || !isKg(weightKg)) return { error: t().training.reps(weightUnit(units)) }
  if (typeof note !== 'string') return { error: 'The note is text.' }
  if (exerciseId === null && !note.trim()) return { error: t().training.milestone }
  return { milestone: { date, exerciseId: exerciseId as number | null, reps, weightKg, note: note.trim() } }
}

export function registerRecordRoutes(app: Express, db: DatabaseSync) {
  const exerciseExists = db.prepare('SELECT 1 FROM exercises WHERE id = ?')

  /** Sends 400 for a body that is no milestone; else the milestone to store. */
  async function parse(body: Record<string, unknown> | undefined, res: Response) {
    const { milestone, error } = milestoneFrom(body, await unitsOf(requestEm()))
    if (milestone && milestone.exerciseId !== null && !exerciseExists.get(milestone.exerciseId)) {
      res.status(400).json({ error: t().training.noSuchExercise })
      return null
    }
    if (!milestone) res.status(400).json({ error })
    return milestone ?? null
  }

  // Newest first.
  app.get('/api/milestones', (_req, res) => {
    res.json(db.prepare(`SELECT ${milestoneColumns} FROM milestones ORDER BY date DESC, id DESC`).all())
  })

  app.post('/api/milestones', async (req, res) => {
    const m = await parse(req.body, res)
    if (!m) return
    const row = db
      .prepare(`INSERT INTO milestones (date, exercise_id, reps, weight_kg, note) VALUES (?, ?, ?, ?, ?) RETURNING ${milestoneColumns}`)
      .get(m.date, m.exerciseId, m.reps, m.weightKg, m.note) as Milestone
    res.status(201).json(row)
  })

  app.put('/api/milestones/:id', async (req, res) => {
    const m = await parse(req.body, res)
    if (!m) return
    const row = db
      .prepare(
        `UPDATE milestones SET date = ?, exercise_id = ?, reps = ?, weight_kg = ?, note = ? WHERE id = ? RETURNING ${milestoneColumns}`,
      )
      .get(m.date, m.exerciseId, m.reps, m.weightKg, m.note, Number(req.params.id))
    if (!row) return res.status(404).json({ error: t().training.noSuchMilestone })
    res.json(row)
  })

  app.delete('/api/milestones/:id', (req, res) => {
    db.prepare('DELETE FROM milestones WHERE id = ?').run(Number(req.params.id))
    res.status(204).end()
  })

  // Per exercise with anything noted: how its record went up (steps, oldest first; the last is the record).
  // Exercises with the newest record first.
  app.get('/api/records', (_req, res) => {
    const exercises = db
      .prepare(
        `SELECT id, name FROM exercises WHERE id IN (
           SELECT exercise_id FROM set_details
           WHERE reps IS NOT NULL OR weight_kg IS NOT NULL OR easier_reps IS NOT NULL OR timed_reps IS NOT NULL
           UNION SELECT exercise_id FROM milestones WHERE reps IS NOT NULL OR weight_kg IS NOT NULL)`,
      )
      .all() as { id: number; name: string }[]
    const weights = weightLogSync(db)
    const bodyKg = (date: string) => weights.current(date)?.kg ?? null // for % of body weight
    const records = exercises.map(({ id, name }) => ({
      exerciseId: id,
      name,
      steps: recordSteps(recordSets(db, id), settingOf(db, id)?.harder ?? null).map((step) => ({ ...step, bodyKg: bodyKg(step.date) })),
    }))
    records.sort((a, b) => b.steps.at(-1)!.date.localeCompare(a.steps.at(-1)!.date) || a.name.localeCompare(b.name))
    res.json(records)
  })
}
