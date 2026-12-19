// The supplements' routes (supplements.ts reads and writes them): GET/POST /api/supplements, PUT/DELETE
// /api/supplements/:id, GET/PUT /api/supplements/slots, GET /api/supplements/day/:date, PUT/DELETE
// /api/supplements/:id/intake/:date, POST /api/supplements/:id/period, GET /api/supplements/:id/intake; and the checks of
// what they are sent.
import type { Express } from 'express'
import { UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import { requestEm } from '../platform/request-em.ts'
import { mealsLoggedOn } from '../diary/index.ts'
import { unitsOf } from '../settings/index.ts'
import { weightLimits, type UnitSystem } from '../../shared/units.ts'
import { waterLog } from './creatine.ts'
import { addDays, isDate, localDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { schedules, weekdayBits, type Schedule } from './schedule.ts'
import { rowId } from '../platform/orm-types.ts'
import { SupplementIntake, SupplementSlotReminder } from './entities.ts'
import {
  byTimeOfDay,
  datesIn,
  dueIn,
  slotsOf,
  Supplement,
  supplementsIn,
  supplementSlots,
  toSupplement,
  type SupplementSlot,
  type TrainingDates,
} from './supplements.ts'

export const supplementUnits = ['g', 'mg', 'µg', 'IU', 'ml', 'capsule', 'tablet', 'drop', 'scoop']

const isSlot = (value: unknown): value is SupplementSlot => supplementSlots.includes(value as SupplementSlot)

/** Longest range "Log a period" fills or clears at once. */
const maxPeriodDays = 400

const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

class InputError extends Error {}

/** The fields of a new or changed supplement, checked; `old` fills what a change leaves out. */
function checkSupplement(body: Record<string, unknown>, units: UnitSystem, old?: Supplement) {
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
  if (name.length > 60) throw new InputError(t().supplements.nameTooLong)
  if (typeof dose !== 'number' || !(dose > 0 && dose <= 100_000)) throw new InputError(t().supplements.dose)
  if (typeof unit !== 'string' || !supplementUnits.includes(unit)) throw new InputError(t().supplements.unit(supplementUnits.join(', ')))
  if (waterKg !== null && (typeof waterKg !== 'number' || !(waterKg >= 0 && waterKg <= 3)))
    throw new InputError(t().supplements.water(weightLimits(0, 3, units)))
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
    weekdays: schedule === 'weekdays' ? weekdayBits(weekdays as number[]) : null, // as stored
  }
}

function checkAmount(amount: unknown) {
  if (typeof amount !== 'number' || !(amount > 0 && amount <= 100_000)) throw new InputError(t().supplements.amount)
  return amount
}

export function registerSupplementRoutes(app: Express, { trainingDates }: { trainingDates: TrainingDates }) {
  /** The supplement with the id of a request's :id, read again (also after a change in this request), or undefined. */
  async function byId(em: EntityManager, id: unknown) {
    const key = rowId(id)
    const row = key === undefined ? null : await em.findOne(Supplement, { id: key }, { refresh: true })
    return row ? toSupplement(row) : undefined
  }

  function fail(res: Parameters<Parameters<Express['get']>[1]>[1], error: unknown) {
    if (error instanceof InputError) return res.status(400).json({ error: error.message })
    // SQLite's error (through the ORM it keeps node:sqlite's code and message), or the ORM's on Postgres
    const sqliteUnique = (error as { code?: string }).code === 'ERR_SQLITE_ERROR' && String((error as Error).message).startsWith('UNIQUE')
    if (sqliteUnique || error instanceof UniqueConstraintViolationException) return res.status(400).json({ error: t().supplements.nameTaken })
    throw error
  }

  // Active supplements (?archived=1: the archived ones), with how often each was taken in the 28 days up to ?date.
  app.get('/api/supplements', async (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localDate()
    const from = addDays(date, -27)
    const em = requestEm()
    const supplements = (await supplementsIn(em, { archived: req.query.archived === '1' ? 1 : 0 })).map(toSupplement)
    const intakes = await em.find(SupplementIntake, { supplementId: { $in: supplements.map((s) => s.id) } })
    const due = await dueIn(em, supplements, from, date, trainingDates)
    const dates = datesIn(from, date)
    res.json(
      supplements.map((s) => {
        const taken = intakes.filter((i) => i.supplementId === s.id)
        // Counted on the days due; as needed, on every day.
        const counted = s.schedule === 'optional' ? null : new Set(dates.filter((day) => due(s, day)))
        const in28 = taken.filter((i) => i.date >= from && i.date <= date && (!counted || counted.has(i.date)))
        const before = taken.filter((i) => i.date <= date).map((i) => i.date)
        return {
          ...s,
          days28: in28.length,
          full28: in28.filter((i) => i.amount >= s.dose).length,
          due28: counted && counted.size,
          lastTaken: before.length ? before.reduce((last, day) => (day > last ? day : last)) : null,
          logged: taken.length,
        }
      }),
    )
  })

  app.post('/api/supplements', async (req, res) => {
    try {
      const em = requestEm()
      const s = checkSupplement(req.body ?? {}, await unitsOf(em))
      // The next position and the new row together, as one statement after the other did before.
      const id = await em.transactional(async (em) => {
        const [last] = await em.find(Supplement, {}, { orderBy: { position: 'desc' }, limit: 1 })
        const position = (last?.position ?? 0) + 1
        return em.insert(Supplement, {
          name: s.name,
          dose: s.dose,
          unit: s.unit,
          waterKg: s.waterKg,
          step: s.step,
          slot: s.slot,
          schedule: s.schedule,
          weekdays: s.weekdays,
          archived: s.archived ? 1 : 0,
          position,
        })
      })
      res.status(201).json(await byId(em, id))
    } catch (error) {
      fail(res, error)
    }
  })

  // Takes only the fields to change.
  app.put('/api/supplements/:id', async (req, res) => {
    const em = requestEm()
    const old = await byId(em, req.params.id)
    if (!old) return res.status(404).json({ error: t().supplements.notFound })
    try {
      const s = checkSupplement(req.body ?? {}, await unitsOf(em), old)
      await em.nativeUpdate(
        Supplement,
        { id: old.id },
        {
          name: s.name,
          dose: s.dose,
          unit: s.unit,
          waterKg: s.waterKg,
          step: s.step,
          slot: s.slot,
          schedule: s.schedule,
          weekdays: s.weekdays,
          archived: s.archived ? 1 : 0,
        },
      )
      res.json(await byId(em, old.id))
    } catch (error) {
      fail(res, error)
    }
  })

  // A supplement that was ever taken is archived instead (its days stay: they count for the creatine water);
  // archived ones are deleted for good, with their days.
  app.delete('/api/supplements/:id', async (req, res) => {
    const em = requestEm()
    const old = await byId(em, req.params.id)
    if (!old) return res.status(404).json({ error: t().supplements.notFound })
    // Whether it was taken and what follows from it together, as before.
    const archived = await em.transactional(async (em) => {
      const logged = await em.count(SupplementIntake, { supplementId: old.id })
      if (logged && !old.archived) {
        await em.nativeUpdate(Supplement, { id: old.id }, { archived: 1 })
        return true
      }
      await em.nativeDelete(Supplement, { id: old.id })
      return false
    })
    if (archived) return res.json({ archived: true })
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
    if (remindBy === null) await em.nativeDelete(SupplementSlotReminder, { slot: key })
    else await em.upsert(SupplementSlotReminder, { slot: key, remindBy }, { onConflictFields: ['userId', 'slot'] })
    res.json(await slotsOf(em))
  })

  // Today's card: the active supplements (and archived ones taken that day) in the order of the day, with the amount
  // taken on :date (null = not taken); the times of day; the creatine state at the end of :date.
  app.get('/api/supplements/day/:date', async (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    const em = requestEm()
    const supplements = await supplementsIn(em)
    const amounts = new Map((await em.find(SupplementIntake, { date })).map((i) => [i.supplementId, i.amount]))
    const shown = byTimeOfDay(supplements.filter((s) => s.archived === 0 || amounts.has(s.id))).map(toSupplement)
    const due = await dueIn(em, shown, date, date, trainingDates)
    const items = shown.map((s) => ({ ...s, amount: amounts.get(s.id) ?? null, due: due(s, date) }))
    const logged = await mealsLoggedOn(em, date)
    const slots = (await slotsOf(em)).map((slot) => ({ ...slot, loggedAt: logged.get(slot.key) ?? null }))
    res.json({ date, items, slots, creatine: (await waterLog(em)).states(date) })
  })

  // Taken on :date: { amount } (default: the usual dose). Again replaces the amount.
  app.put('/api/supplements/:id/intake/:date', async (req, res) => {
    const { date } = req.params
    const em = requestEm()
    const supplement = await byId(em, req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    try {
      const amount = req.body?.amount === undefined || req.body.amount === null ? supplement.dose : checkAmount(req.body.amount)
      await em.upsert(SupplementIntake, { supplementId: supplement.id, date, amount })
      res.json({ supplementId: supplement.id, date, amount })
    } catch (error) {
      fail(res, error)
    }
  })

  app.delete('/api/supplements/:id/intake/:date', async (req, res) => {
    // Only real ids and dates are stored, so nothing else can be there; Postgres would refuse it.
    const id = rowId(req.params.id)
    if (id !== undefined && isDate(req.params.date)) await requestEm().nativeDelete(SupplementIntake, { supplementId: id, date: req.params.date })
    res.status(204).end()
  })

  // "Log a period": { from, to, amount } takes it every day from..to (replacing those days' amounts);
  // amount null clears the days instead. For filling in what was taken before the app knew about it.
  app.post('/api/supplements/:id/period', async (req, res) => {
    const em = requestEm()
    const supplement = await byId(em, req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    const { from, to } = req.body ?? {}
    if (!isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: t().supplements.period })
    if (from < addDays(to, 1 - maxPeriodDays)) return res.status(400).json({ error: t().supplements.periodDays(maxPeriodDays) })
    try {
      const amount = req.body.amount === null ? null : req.body.amount === undefined ? supplement.dose : checkAmount(req.body.amount)
      const dates: string[] = []
      for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
      await em.transactional(async (em) => {
        // Every date from..to: cleared at once, or each day's amount replaced.
        if (amount === null) await em.nativeDelete(SupplementIntake, { supplementId: supplement.id, date: { $gte: from, $lte: to } })
        else
          await em.upsertMany(
            SupplementIntake,
            dates.map((date) => ({ supplementId: supplement.id, date, amount })),
          )
      })
      res.json({ supplementId: supplement.id, from, to, amount, days: dates.length })
    } catch (error) {
      fail(res, error)
    }
  })

  // The days taken ?from..?to (default: the last 8 weeks up to today), and for a water-holding supplement the stores
  // and the water at the end of each date.
  app.get('/api/supplements/:id/intake', async (req, res) => {
    const em = requestEm()
    const supplement = await byId(em, req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    const to = isDate(req.query.to) ? req.query.to : localDate()
    const from = isDate(req.query.from) ? req.query.from : addDays(to, -55)
    if (from > to || from < addDays(to, -370)) return res.status(400).json({ error: 'At most a year, from before to.' })
    const days = (await em.find(SupplementIntake, { supplementId: supplement.id, date: { $gte: from, $lte: to } }, { orderBy: { date: 'asc' } })).map(
      ({ date, amount }) => ({ date, amount }),
    )
    const due = await dueIn(em, [supplement], from, to, trainingDates)
    const notDue = datesIn(from, to).filter((date) => !due(supplement, date))
    const water =
      supplement.waterKg === null
        ? null
        : (await waterLog(em)).saturations(supplement.id, from, to).map(({ date, saturation }) => ({
            date,
            saturationPct: Math.round(saturation * 100),
            waterKg: Math.round(saturation * supplement.waterKg! * 100) / 100,
          }))
    res.json({ supplement, from, to, days, notDue, water })
  })
}
