// The training log's routes (log.ts reads and writes it): the Training day of a date and what is done in it
// (/api/days/:date: sets, extras, set details, boulders, skips, efforts, the note), the week (/api/weeks/:date), the history
// (/api/history/:date), an exercise's sessions, and the sets done as CSV (/api/export.csv).
import type { Express, Response } from 'express'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { weightUnit } from '../../shared/units.ts'
import { isDate } from '../../shared/dates.ts'
import { isSetsDone, setLimits } from '../../shared/training/rules.ts'
import { loadWeightLog } from '../body/index.ts'
import { settingOn } from './setting.ts'
import { t } from '../../shared/i18n/index.ts'
import { DayEffort, DayNote, Exercise, SetLog, SkippedExercise } from './entities.ts'
import { assertBindable, rowId } from '../platform/orm-types.ts'
import { allClimbs, climbsOfExercise, noteClimbs } from './climbs.ts'
import {
  addExtra,
  bodyKgOn,
  effortOf,
  noteSet,
  setDetails,
  setSetsDone,
  setsCsv,
  takeOffExtra,
  takeOut,
  trainingDay,
  trainingHistory,
  trainingWeek,
} from './log.ts'

/** Most weeks GET /api/history/:date sends (ten years; the app asks for 8). */
export const maxHistoryWeeks = 520

export function registerLogRoutes(app: Express) {
  /** For the routes that read or write a :date's log: answers 400 when it is no date (shared/dates.ts), and says so. */
  function refuseNoDate(date: string, res: Response) {
    if (isDate(date)) return false
    res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    return true
  }

  app.get('/api/days/:date', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    res.json(await trainingDay(requestEm(), req.params.date))
  })

  app.put('/api/days/:date/exercises/:exerciseId', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    const setsDone: unknown = req.body?.setsDone
    if (!isSetsDone(setsDone)) return res.status(400).json({ error: `setsDone is a whole number from 0 to ${setLimits.maxSets}.` })
    await setSetsDone(requestEm(), req.params.date, Number(req.params.exerciseId), setsDone)
    res.status(204).end()
  })

  app.put('/api/days/:date/exercises/:exerciseId/sets/:setNumber', async (req, res) => {
    const { date, exerciseId, setNumber } = req.params
    if (refuseNoDate(date, res)) return
    const wrong = await noteSet(requestEm(), date, Number(exerciseId), Number(setNumber), req.body ?? {})
    if (wrong === 'values') return res.status(400).json({ error: t().training.reps(weightUnit(await unitsOf(requestEm()))) })
    if (wrong === 'bands') return res.status(400).json({ error: t().training.setBands })
    res.status(204).end()
  })

  // A colour's whole row, so it can be sent twice; the first boulders log the session with it, in one request.
  app.put('/api/days/:date/exercises/:exerciseId/climbs/:colourId', async (req, res) => {
    const { date, exerciseId, colourId } = req.params
    if (refuseNoDate(date, res)) return
    const wrong = await noteClimbs(requestEm(), date, exerciseId, colourId, req.body)
    if (wrong === 'counts') return res.status(400).json({ error: t().training.climbs })
    if (wrong === 'exercise') return res.status(404).json({ error: t().training.noSuchExercise })
    if (wrong === 'colour') return res.status(404).json({ error: t().training.noSuchColour })
    res.status(204).end()
  })

  // INSERT OR IGNORE as before: a second time changes nothing; an :exerciseId that is no number (NULL, which the NOT
  // NULL ignored) neither. One that is no exercise is refused, as before.
  app.put('/api/days/:date/exercises/:exerciseId/skip', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    const exerciseId = Number(req.params.exerciseId)
    if (!Number.isNaN(exerciseId)) {
      const qb = (requestEm() as SqlEntityManager).createQueryBuilder(SkippedExercise).insert({ date: req.params.date, exerciseId }).onConflict().ignore()
      await qb.applyFilters()
      await qb.execute('run')
    }
    res.status(204).end()
  })

  app.delete('/api/days/:date/exercises/:exerciseId/skip', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined) await requestEm().nativeDelete(SkippedExercise, { date: req.params.date, exerciseId })
    res.status(204).end()
  })

  // The day's effort: 0 for the exercises without one of their own, else that exercise's id.
  app.put('/api/days/:date/efforts/:exerciseId', async (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const rpe = req.body?.rpe
    if (!isDate(date)) return res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    if (!Number.isInteger(rpe) || rpe < 1 || rpe > 10) return res.status(400).json({ error: t().training.rpe })
    const em = requestEm()
    const id = rowId(exerciseId)
    if (exerciseId !== 0 && (id === undefined || !(await em.findOne(Exercise, { id })))) return res.status(400).json({ error: t().training.noSuchExercise })
    await em.upsert(DayEffort, { date, exerciseId, rpe })
    res.status(204).end()
  })

  app.delete('/api/days/:date/efforts/:exerciseId', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined) await requestEm().nativeDelete(DayEffort, { date: req.params.date, exerciseId })
    res.status(204).end()
  })

  app.put('/api/days/:date/note', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    assertBindable(req.body.note)
    await requestEm().upsert(DayNote, { date: req.params.date, note: req.body.note })
    res.status(204).end()
  })

  app.delete('/api/days/:date/exercises/:exerciseId', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined) await takeOut(requestEm(), req.params.date, exerciseId)
    res.status(204).end()
  })

  // Puts an exercise on the date without a set (Add an extra, a swap); one on it already stays, with its sets. (Up to 0.5.0 the
  // app sent setsDone 0 for it, PUT …/exercises/:exerciseId, which took back sets logged on another device meanwhile.)
  app.put('/api/days/:date/extras/:exerciseId', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId === undefined) return res.status(400).json({ error: t().training.noSuchExercise })
    await addExtra(requestEm(), req.params.date, exerciseId)
    res.status(204).end()
  })

  // Takes an extra off the date while nothing is logged of it (Undo swap, ×): the page that asks may not have seen what was
  // logged on another device meanwhile, so it is decided here. (400, as 409 makes the phone's queue try again.)
  app.delete('/api/days/:date/extras/:exerciseId', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined && (await takeOffExtra(requestEm(), req.params.date, exerciseId)) === 'has sets')
      return res.status(400).json({ error: t().training.extraHasSets })
    res.status(204).end()
  })

  app.get('/api/weeks/:date', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    // Planned sets still to come count from ?from (the viewer's today) on; earlier days are over.
    res.json(await trainingWeek(requestEm(), req.params.date, String(req.query.from ?? req.params.date)))
  })

  app.get('/api/history/:date', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    const weeks = Number(req.query.weeks ?? 8)
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > maxHistoryWeeks) return res.status(400).json({ error: `Send ?weeks= from 1 to ${maxHistoryWeeks}.` })
    res.json(await trainingHistory(requestEm(), req.params.date, weeks))
  })

  app.get('/api/exercises/:id/sessions', async (req, res) => {
    const id = Number(req.params.id)
    const em = requestEm()
    const exerciseId = rowId(id) // one no row can have: none, as SQLite found none
    const sessions = exerciseId === undefined ? [] : await em.find(SetLog, { exerciseId, setsDone: { $gt: 0 } }, { orderBy: { date: 'desc' }, limit: 30 })
    const weights = await loadWeightLog(em)
    const climbs = exerciseId === undefined ? new Map() : await climbsOfExercise(em, exerciseId)
    const answer = []
    for (const session of sessions)
      answer.push({
        date: session.date,
        setsDone: session.setsDone,
        details: await setDetails(em, session.date, id),
        rpe: await effortOf(em, session.date, id),
        bodyKg: bodyKgOn(weights, session.date),
        setting: (await settingOn(em, id, session.date))?.value ?? null,
        ...(climbs.has(session.date) && { climbs: climbs.get(session.date) }),
      })
    res.json(answer)
  })

  // For History's pyramid (4 or 12 weeks) and the records per gym.
  app.get('/api/climbs', async (_req, res) => {
    res.json(await allClimbs(requestEm()))
  })

  app.get('/api/export.csv', async (_req, res) => {
    const csv = await setsCsv(requestEm())
    res
      .attachment(`training-sets-${new Date().toISOString().slice(0, 10)}.csv`)
      .type('text/csv')
      .send(csv)
  })
}
