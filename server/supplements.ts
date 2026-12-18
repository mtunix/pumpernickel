// Supplements: what you take (name, usual dose, unit) and, per date, whether and how much you took it. Ticked on Today,
// managed under More → Supplements. A supplement can be marked as holding water (creatine): see creatine.ts for what
// that does to the weight numbers.
// GET/POST /api/supplements, PUT/DELETE /api/supplements/:id, GET /api/supplements/day/:date,
// PUT/DELETE /api/supplements/:id/intake/:date, POST /api/supplements/:id/period, GET /api/supplements/:id/intake.
// A dose can be taken in steps (2 capsules, one at a time: step 1): a day is complete once the amount reaches the
// dose, partial below it. Each time of day can have a reminder time (GET/PUT /api/supplements/slots; reminders.ts sends
// it for the supplements due and not complete, for a meal's time also 30 minutes after the meal is logged).
import type { Express } from 'express'
import { requestEm } from './platform/request-em.ts'
import { unitsOf } from './settings/settings.ts'
import { weightLimits, type UnitSystem } from '../shared/units.ts'
import { waterLog } from './creatine.ts'
import { addDays, isDate, localDate } from '../shared/dates.ts'
import { t } from '../shared/i18n/index.ts'
import { meals } from './diary/meals.ts'
import { DiaryEntry } from './diary/diary.ts'
import { isDue, schedules, weekdayBits, weekdaysOf, type Schedule } from './supplement-schedule.ts'
import { trainingDates } from './training/log.ts'
import { defineEntity, p, UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { DayType, FlagType, RealType, rowId } from './platform/orm-types.ts'
import { owner } from './platform/owner.ts'

/** A supplement: its usual dose (a tick on Today logs it) and, for creatine, the water it holds. */
export const Supplement = defineEntity({
  name: 'Supplement',
  tableName: 'supplements',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    dose: p.type(RealType), // the usual amount, in unit; a tick on Today logs this
    unit: p.text(),
    waterKg: p.type(RealType).nullable(), // creatine: kg of water held with full stores; NULL = holds none
    archived: p.type(FlagType).default(0), // off Today; its intakes stay (and still count for the water)
    position: p.integer().default(0),
    step: p.type(RealType).nullable(), // amount one tap on Today adds; NULL = the whole dose
    slot: p.text().default('any'), // the time of day it is taken: supplementSlots
    schedule: p.text().default('daily'), // how often: daily, optional (as needed), training (days), weekdays
    weekdays: p.integer().nullable(), // schedule weekdays: bit 1 = Monday … 64 = Sunday (supplement-schedule.ts); else NULL
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'supplements_name_unique', properties: ['userId', 'name'] }],
  checks: [
    { name: 'supplements_name_check', expression: "trim(name) <> ''" },
    { name: 'supplements_dose_check', expression: 'dose > 0' },
    { name: 'supplements_water_kg_check', expression: 'water_kg BETWEEN 0 AND 3' },
    { name: 'supplements_step_check', expression: 'step > 0' },
    { name: 'supplements_slot_check', expression: "slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any')" }, // slotCheck
    { name: 'supplements_schedule_check', expression: "schedule IN ('daily', 'optional', 'training', 'weekdays')" },
    { name: 'supplements_weekdays_check', expression: 'weekdays BETWEEN 1 AND 127' },
  ],
})

/** One row per supplement and date it was taken: the amount that day, in the supplement's unit. */
export const SupplementIntake = defineEntity({
  name: 'SupplementIntake',
  tableName: 'supplement_intake',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    supplementId: () => p.manyToOne(Supplement).mapToPk().fieldName('supplement_id').primary().deleteRule('cascade').updateRule('no action'),
    date: p.type(DayType).primary(), // YYYY-MM-DD
    amount: p.type(RealType),
  },
  checks: [{ name: 'supplement_intake_amount_check', expression: 'amount > 0' }],
})

const slotCheck = "slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any')"

/** A time of day with a reminder: a push by remindBy (a meal's time also 30 minutes after the meal is logged). */
export const SupplementSlotReminder = defineEntity({
  name: 'SupplementSlotReminder',
  tableName: 'supplement_slot_reminders',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    slot: p.text().primary(), // supplementSlots
    remindBy: p.text(), // local "HH:MM"
  },
  checks: [{ name: 'supplement_slot_reminders_slot_check', expression: slotCheck }],
})

/** Reminders of a time of day sent, so each goes out at most once a day. */
export const SupplementSlotReminderSent = defineEntity({
  name: 'SupplementSlotReminderSent',
  tableName: 'supplement_slot_reminders_sent',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD, local
    slot: p.text().primary(),
    sentAt: p.text(), // ISO timestamp
  },
})

export const supplementTables = ['supplements', 'supplement_intake', 'supplement_slot_reminders', 'supplement_slot_reminders_sent']

export const supplementUnits = ['g', 'mg', 'µg', 'IU', 'ml', 'capsule', 'tablet', 'drop', 'scoop']

/** The times of day a supplement is taken, in the order of the day; breakfast, lunch and dinner are the diary's meals. */
export const supplementSlots = ['waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any'] as const
export type SupplementSlot = (typeof supplementSlots)[number]
const isSlot = (value: unknown): value is SupplementSlot => supplementSlots.includes(value as SupplementSlot)

/**
 * The times in the order of the day, each with its name (the meals' as named in the diary, the others' in the language
 * now) and its reminder time (null: none).
 */
export async function slotsOf(em: EntityManager) {
  const mealNames = new Map((await meals(em)).map((meal) => [meal.key as string, meal.name]))
  const names = t().supplements.slots
  const remindBy = new Map((await em.find(SupplementSlotReminder, {})).map((row) => [row.slot, row.remindBy]))
  return supplementSlots.map((key) => ({
    key,
    name: mealNames.get(key) ?? names[key as keyof typeof names],
    remindBy: remindBy.get(key) ?? null,
  }))
}

/**
 * When each meal was first logged on date: the created_at of its first entry made on that local date (one logged
 * ahead the day before doesn't count).
 */
async function mealsLoggedOn(em: EntityManager, date: string) {
  const logged = new Map<string, string>()
  for (const entry of await em.find(DiaryEntry, { date }, { orderBy: { createdAt: 'asc' } }))
    if (!logged.has(entry.meal) && localDate(new Date(entry.createdAt)) === date) logged.set(entry.meal, entry.createdAt)
  return logged
}

/** Supplements in the order of the day: by time, then by their own order. */
const byTimeOfDay = <S extends { slot: string; position: number; id: number }>(list: S[]) =>
  [...list].sort(
    (a, b) => supplementSlots.indexOf(a.slot as SupplementSlot) - supplementSlots.indexOf(b.slot as SupplementSlot) || a.position - b.position || a.id - b.id,
  )

/**
 * Whether each supplement is due on a date from..to (supplement-schedule.ts); the training days are read only when one
 * is taken on them.
 */
async function dueIn(em: EntityManager, supplements: Pick<Supplement, 'schedule' | 'weekdays'>[], from: string, to: string) {
  const training = supplements.some((s) => s.schedule === 'training') ? await trainingDates(em, from, to) : new Set<string>()
  return (s: Pick<Supplement, 'schedule' | 'weekdays'>, date: string) => isDue(s, date, training.has(date))
}

/** The dates from..to. */
function datesIn(from: string, to: string) {
  const dates: string[] = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
}

/** Longest range "Log a period" fills or clears at once. */
const maxPeriodDays = 400

export type Supplement = {
  id: number
  name: string
  dose: number
  unit: string
  waterKg: number | null
  step: number | null // amount one tap adds; null = the whole dose
  slot: SupplementSlot
  schedule: Schedule
  weekdays: number[] | null // Monday 1 … Sunday 7, for schedule weekdays
  archived: boolean
  position: number
}

const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

type SupplementRow = {
  id: number
  name: string
  dose: number
  unit: string
  waterKg?: number | null
  step?: number | null
  slot?: string
  schedule?: string
  weekdays?: number | null
  archived: number
  position: number
}

/** A supplement as the API sends it: its columns in the table's order, archived true or false. */
const toSupplement = (row: SupplementRow): Supplement => ({
  id: row.id,
  name: row.name,
  dose: row.dose,
  unit: row.unit,
  waterKg: row.waterKg ?? null,
  step: row.step ?? null,
  slot: (row.slot ?? 'any') as SupplementSlot,
  schedule: (row.schedule ?? 'daily') as Schedule,
  weekdays: row.weekdays == null ? null : weekdaysOf(row.weekdays),
  archived: row.archived === 1,
  position: row.position,
})

/** The supplements (all, or those matching where) in their order on Today: position, then id. */
const supplementsIn = (em: EntityManager, where: { archived?: number } = {}) => em.find(Supplement, where, { orderBy: { position: 'asc', id: 'asc' } })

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

export function registerSupplementRoutes(app: Express) {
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
    const due = await dueIn(em, supplements, from, date)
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
    const due = await dueIn(em, shown, date, date)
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
    const due = await dueIn(em, [supplement], from, to)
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

export type Adherence = { id: number; name: string; dose: number; unit: string; full: number; partial: number; due: number | null }

/**
 * Per supplement taken in from..to (active ones, and archived ones taken then): the days due (null as needed), and
 * among them (as needed: among all) the days complete and the days partial.
 */
export async function supplementAdherence(em: EntityManager, from: string, to: string): Promise<Adherence[]> {
  const supplements = (await supplementsIn(em)).map(toSupplement)
  const intakes = await em.find(SupplementIntake, { date: { $gte: from, $lte: to } })
  const isDueOn = await dueIn(em, supplements, from, to)
  const dates = datesIn(from, to)
  return supplements.flatMap((s) => {
    const all = intakes.filter((i) => i.supplementId === s.id)
    if (s.archived && !all.length) return []
    const due = s.schedule === 'optional' ? null : dates.filter((date) => isDueOn(s, date))
    const taken = due ? all.filter((i) => due.includes(i.date)) : all
    const full = taken.filter((i) => i.amount >= s.dose).length
    return [{ id: s.id, name: s.name, dose: s.dose, unit: s.unit, full, partial: taken.length - full, due: due && due.length }]
  })
}

export type DueSupplement = { id: number; name: string; dose: number; unit: string; amount: number }
export type DueSlot = { slot: SupplementSlot; name: string; supplements: DueSupplement[] }

/** Minutes after a meal is first logged that its time's reminder comes, if before its reminder time. */
const afterMealMinutes = 30

/**
 * The times of day whose reminder has come at now (local date and time "HH:MM"), not sent yet that day, each with its
 * supplements due that day and not complete (none: left out). A time's reminder comes at its remindBy, a meal's also
 * 30 minutes after the meal was first logged that day.
 */
export async function dueSlotReminders(em: EntityManager, date: string, time: string, now: Date): Promise<DueSlot[]> {
  const reminders = await em.find(SupplementSlotReminder, {})
  if (!reminders.length) return []
  const sent = new Set((await em.find(SupplementSlotReminderSent, { date })).map((row) => row.slot))
  const logged = await mealsLoggedOn(em, date)
  const come = new Set(
    reminders
      .filter((r) => !sent.has(r.slot))
      .filter((r) => {
        const meal = logged.get(r.slot)
        return time >= r.remindBy || (meal !== undefined && now.getTime() >= Date.parse(meal) + afterMealMinutes * 60_000)
      })
      .map((r) => r.slot),
  )
  if (!come.size) return []
  const supplements = byTimeOfDay((await supplementsIn(em, { archived: 0 })).map(toSupplement)).filter((s) => come.has(s.slot))
  const amounts = new Map((await em.find(SupplementIntake, { date })).map((i) => [i.supplementId, i.amount]))
  const due = await dueIn(em, supplements, date, date)
  const open = supplements
    .filter((s) => due(s, date))
    .map((s) => ({ id: s.id, name: s.name, dose: s.dose, unit: s.unit, amount: amounts.get(s.id) ?? 0, slot: s.slot }))
    .filter((s) => s.amount < s.dose)
  return (await slotsOf(em)).flatMap(({ key, name }) => {
    const mine = open.filter((s) => s.slot === key).map(({ slot: _, ...s }) => s)
    return mine.length ? [{ slot: key, name, supplements: mine }] : []
  })
}

export async function markSlotReminderSent(em: EntityManager, date: string, slot: SupplementSlot, at: string) {
  // INSERT OR IGNORE (the query builder: em.insert has no ON CONFLICT DO NOTHING)
  const insert = (em as SqlEntityManager)
    .createQueryBuilder(SupplementSlotReminderSent)
    .insert({ date, slot, sentAt: at })
    .onConflict(['userId', 'date', 'slot'])
    .ignore()
  await insert.applyFilters()
  await insert.execute('run')
}
