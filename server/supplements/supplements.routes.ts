// The supplements' routes: /api/supplements and /api/supplements/:id (supplements.ts), /api/supplements/slots, the times
// of day and their reminders (slots.ts), and /api/supplements/day/:date, /api/supplements/:id/intake(/:date) and
// /api/supplements/:id/period, the days taken (intake.ts); and the checks of what they are sent.
import type { Express, Response } from 'express'
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { weightLimits, type UnitSystem } from '../../shared/units.ts'
import { addDays, isDate, isTime, localDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { isWaterKg, schedules, supplementLimits, supplementSlots, supplementUnits, type Schedule, type SupplementSlot } from '../../shared/supplements.ts'
import { rowId } from '../platform/orm-types.ts'
import { clearIntake, intakeHistory, supplementDay, takeOverPeriod, takeSupplement } from './intake.ts'
import { setSlotReminder, slotsOf } from './slots.ts'
import {
  addSupplement,
  changeSupplement,
  removeSupplement,
  supplementById,
  supplementList,
  type Supplement,
  type SupplementFields,
  type TrainingDates,
} from './supplements.ts'

const isSlot = (value: unknown): value is SupplementSlot => supplementSlots.includes(value as SupplementSlot)

/** A dose, or an amount taken. */
const isAmount = (value: unknown): value is number => typeof value === 'number' && value > 0 && value <= supplementLimits.maxAmount

/** Longest range "Log a period" fills or clears at once. */
const maxPeriodDays = 400

class InputError extends Error {}

/** The fields of a new or changed supplement, checked; `old` fills what a change leaves out. */
function checkSupplement(body: Record<string, unknown>, units: UnitSystem, old?: Supplement): SupplementFields {
  const name = body.name === undefined ? old?.name : typeof body.name === 'string' ? body.name.trim() : ''
  const dose = body.dose === undefined ? old?.dose : body.dose
  const unit = body.unit === undefined ? old?.unit : body.unit
  const waterKg = body.waterKg === undefined ? (old?.waterKg ?? null) : body.waterKg
  const archived = body.archived === undefined ? (old?.archived ?? false) : body.archived
  const step = body.step === undefined ? (old?.step ?? null) : body.step === '' ? null : body.step
  const slot = body.slot === undefined ? (old?.slot ?? 'any') : body.slot
  const schedule = body.schedule === undefined ? (old?.schedule ?? 'daily') : body.schedule
  const weekdays = body.weekdays === undefined && body.schedule === undefined ? (old?.weekdays ?? null) : body.weekdays
  if (!name) throw new InputError(t().supplements.enterName)
  if (name.length > supplementLimits.maxName) throw new InputError(t().supplements.nameTooLong)
  if (!isAmount(dose)) throw new InputError(t().supplements.dose)
  if (typeof unit !== 'string' || !supplementUnits.includes(unit)) throw new InputError(t().supplements.unit(supplementUnits.join(', ')))
  if (waterKg !== null && !isWaterKg(waterKg)) throw new InputError(t().supplements.water(weightLimits(0, supplementLimits.maxWaterKg, units)))
  if (waterKg !== null && unit !== 'g') throw new InputError(t().supplements.creatineInGrams)
  if (typeof archived !== 'boolean') throw new InputError('archived must be true or false.')
  if (step !== null && (typeof step !== 'number' || !(step > 0))) throw new InputError(t().supplements.step)
  if (step !== null && step > dose) throw new InputError(t().supplements.stepAtMostDose)
  if (!isSlot(slot)) throw new InputError(t().supplements.slot(supplementSlots.join(', ')))
  if (!schedules.includes(schedule as Schedule)) throw new InputError(t().supplements.schedule(schedules.join(', ')))
  const isWeekdays = Array.isArray(weekdays) && weekdays.length > 0 && weekdays.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)
  if (schedule === 'weekdays' && !isWeekdays) throw new InputError(t().supplements.weekdays)
  return {
    name,
    dose,
    unit,
    waterKg,
    archived,
    step: step === dose ? null : (step as number | null),
    slot,
    schedule: schedule as Schedule,
    weekdays: schedule === 'weekdays' ? (weekdays as number[]) : null,
  }
}

function checkAmount(amount: unknown) {
  if (!isAmount(amount)) throw new InputError(t().supplements.amount)
  return amount
}

export function registerSupplementRoutes(app: Express, { trainingDates }: { trainingDates: TrainingDates }) {
  function fail(res: Response, error: unknown) {
    if (error instanceof InputError) return res.status(400).json({ error: error.message })
    if (error instanceof UniqueConstraintViolationException) return res.status(400).json({ error: t().supplements.nameTaken })
    throw error
  }

  // Active supplements (?archived=1: the archived ones), with how often each was taken in the 28 days up to ?date.
  app.get('/api/supplements', async (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localDate()
    res.json(await supplementList(requestEm(), { archived: req.query.archived === '1', date }, trainingDates))
  })

  app.post('/api/supplements', async (req, res) => {
    try {
      const em = requestEm()
      const id = await addSupplement(em, checkSupplement(req.body ?? {}, await unitsOf(em)))
      res.status(201).json(await supplementById(em, id))
    } catch (error) {
      fail(res, error)
    }
  })

  // Takes only the fields to change.
  app.put('/api/supplements/:id', async (req, res) => {
    const em = requestEm()
    const old = await supplementById(em, req.params.id)
    if (!old) return res.status(404).json({ error: t().supplements.notFound })
    try {
      await changeSupplement(em, old.id, checkSupplement(req.body ?? {}, await unitsOf(em), old))
      res.json(await supplementById(em, old.id))
    } catch (error) {
      fail(res, error)
    }
  })

  // A supplement that was ever taken is archived instead (its days stay: they count for the creatine water);
  // archived ones are deleted for good, with their days.
  app.delete('/api/supplements/:id', async (req, res) => {
    const em = requestEm()
    const old = await supplementById(em, req.params.id)
    if (!old) return res.status(404).json({ error: t().supplements.notFound })
    if ((await removeSupplement(em, old)) === 'archived') return res.json({ archived: true })
    res.status(204).end()
  })

  // The times of day, in the order of the day, with their names and reminder times.
  app.get('/api/supplements/slots', async (_req, res) => {
    res.json(await slotsOf(requestEm()))
  })

  // A time's reminder: { remindBy: "HH:MM" } sets it, null takes it away. Answers all the times.
  app.put('/api/supplements/slots/:key', async (req, res) => {
    const { key } = req.params
    if (!isSlot(key)) return res.status(404).json({ error: 'No such time of day.' })
    const remindBy = req.body?.remindBy ?? null
    if (remindBy !== null && !isTime(remindBy)) return res.status(400).json({ error: 'Times are HH:MM, e.g. 14:00.' })
    const em = requestEm()
    await setSlotReminder(em, key, remindBy)
    res.json(await slotsOf(em))
  })

  // Today's card: what is taken on :date, by the times of day.
  app.get('/api/supplements/day/:date', async (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json(await supplementDay(requestEm(), date, trainingDates))
  })

  // Taken on :date: { amount } (default: the usual dose). Again replaces the amount.
  app.put('/api/supplements/:id/intake/:date', async (req, res) => {
    const { date } = req.params
    const em = requestEm()
    const supplement = await supplementById(em, req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    try {
      const amount = req.body?.amount === undefined || req.body.amount === null ? supplement.dose : checkAmount(req.body.amount)
      await takeSupplement(em, supplement.id, date, amount)
      res.json({ supplementId: supplement.id, date, amount })
    } catch (error) {
      fail(res, error)
    }
  })

  app.delete('/api/supplements/:id/intake/:date', async (req, res) => {
    // Only real ids and dates are stored, so nothing else can be there; Postgres would refuse it.
    const id = rowId(req.params.id)
    if (id !== undefined && isDate(req.params.date)) await clearIntake(requestEm(), id, req.params.date)
    res.status(204).end()
  })

  // "Log a period": { from, to, amount } takes it every day from..to (replacing those days' amounts);
  // amount null clears the days instead. For filling in what was taken before the app knew about it.
  app.post('/api/supplements/:id/period', async (req, res) => {
    const em = requestEm()
    const supplement = await supplementById(em, req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    const { from, to } = req.body ?? {}
    if (!isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: t().supplements.period })
    if (from < addDays(to, 1 - maxPeriodDays)) return res.status(400).json({ error: t().supplements.periodDays(maxPeriodDays) })
    try {
      const amount = req.body.amount === null ? null : req.body.amount === undefined ? supplement.dose : checkAmount(req.body.amount)
      const days = await takeOverPeriod(em, supplement.id, from, to, amount)
      res.json({ supplementId: supplement.id, from, to, amount, days })
    } catch (error) {
      fail(res, error)
    }
  })

  // The days taken ?from..?to (default: the last 8 weeks up to today), and for a water-holding supplement the stores
  // and the water at the end of each date.
  app.get('/api/supplements/:id/intake', async (req, res) => {
    const em = requestEm()
    const supplement = await supplementById(em, req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    const to = isDate(req.query.to) ? req.query.to : localDate()
    const from = isDate(req.query.from) ? req.query.from : addDays(to, -55)
    if (from > to || from < addDays(to, -370)) return res.status(400).json({ error: 'At most a year, from before to.' })
    res.json({ supplement, from, to, ...(await intakeHistory(em, supplement, from, to, trainingDates)) })
  })
}
