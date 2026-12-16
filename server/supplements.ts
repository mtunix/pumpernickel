// Supplements: what you take (name, usual dose, unit) and, per date, whether and how much you took it. Ticked on Today,
// managed under More → Supplements. A supplement can be marked as holding water (creatine): see creatine.ts for what
// that does to the weight numbers.
// GET/POST /api/supplements, PUT/DELETE /api/supplements/:id, GET /api/supplements/day/:date,
// PUT/DELETE /api/supplements/:id/intake/:date, POST /api/supplements/:id/period, GET /api/supplements/:id/intake.
// A dose can be taken in steps (2 capsules, one at a time: step 1): a day is complete once the amount reaches the
// dose, partial below it. A supplement can have a reminder time (sent by reminders.ts when the dose isn't complete).
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { unitsOfSync } from './settings.ts'
import { weightLimits, type UnitSystem } from './units.ts'
import { waterLog } from './creatine.ts'
import { addDays, isDate, localDate } from './dates.ts'
import { inTransaction } from './transaction.ts'
import { t } from './i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType, RealType } from './orm-types.ts'

/** A supplement: its usual dose (a tick on Today logs it) and, for creatine, the water it holds. */
export const Supplement = defineEntity({
  name: 'Supplement',
  tableName: 'supplements',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text().unique(),
    dose: p.type(RealType), // the usual amount, in unit; a tick on Today logs this
    unit: p.text(),
    waterKg: p.type(RealType).nullable(), // creatine: kg of water held with full stores; NULL = holds none
    archived: p.type(FlagType).default(0), // off Today; its intakes stay (and still count for the water)
    position: p.integer().default(0),
    step: p.type(RealType).nullable(), // amount one tap on Today adds; NULL = the whole dose
    remindAt: p.text().nullable(), // local "HH:MM": a reminder when the dose isn't complete by then; NULL = none
  },
  checks: [
    { name: 'supplements_name_check', expression: "trim(name) <> ''" },
    { name: 'supplements_dose_check', expression: 'dose > 0' },
    { name: 'supplements_water_kg_check', expression: 'water_kg BETWEEN 0 AND 3' },
    { name: 'supplements_step_check', expression: 'step > 0' },
  ],
})

/** One row per supplement and date it was taken: the amount that day, in the supplement's unit. */
export const SupplementIntake = defineEntity({
  name: 'SupplementIntake',
  tableName: 'supplement_intake',
  properties: {
    supplementId: () => p.manyToOne(Supplement).mapToPk().fieldName('supplement_id').primary().deleteRule('cascade').updateRule('no action'),
    date: p.type(DayType).primary(), // YYYY-MM-DD
    amount: p.type(RealType),
  },
  checks: [{ name: 'supplement_intake_amount_check', expression: 'amount > 0' }],
})

/** Supplement reminders sent, so each goes out at most once a day. */
export const SupplementReminderSent = defineEntity({
  name: 'SupplementReminderSent',
  tableName: 'supplement_reminders_sent',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD, local
    supplementId: () => p.manyToOne(Supplement).mapToPk().fieldName('supplement_id').primary().deleteRule('cascade').updateRule('no action'),
    sentAt: p.text(),
  },
})
// Plus step and remind_at (addedColumns in db.ts).

export const supplementTables = ['supplements', 'supplement_intake', 'supplement_reminders_sent']

export const supplementUnits = ['g', 'mg', 'µg', 'IU', 'ml', 'capsule', 'tablet', 'drop', 'scoop']

/** Longest range "Log a period" fills or clears at once. */
const maxPeriodDays = 400

export type Supplement = {
  id: number
  name: string
  dose: number
  unit: string
  waterKg: number | null
  step: number | null // amount one tap adds; null = the whole dose
  remindAt: string | null // "HH:MM"
  archived: boolean
  position: number
}

const columns = 'id, name, dose, unit, water_kg AS waterKg, step, remind_at AS remindAt, archived, position'
const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const toSupplement = (row: Record<string, unknown>): Supplement => ({ ...(row as Supplement), archived: row.archived === 1 })

class InputError extends Error {}

/** The fields of a new or changed supplement, checked; `old` fills what a change leaves out. */
function checkSupplement(body: Record<string, unknown>, units: UnitSystem, old?: Supplement) {
  const name = body.name === undefined ? old?.name : typeof body.name === 'string' ? body.name.trim() : ''
  const dose = body.dose === undefined ? old?.dose : body.dose
  const unit = body.unit === undefined ? old?.unit : body.unit
  const waterKg = body.waterKg === undefined ? (old?.waterKg ?? null) : body.waterKg
  const archived = body.archived === undefined ? (old?.archived ?? false) : body.archived
  const step = body.step === undefined ? (old?.step ?? null) : body.step === '' ? null : body.step
  const remindAt = body.remindAt === undefined ? (old?.remindAt ?? null) : body.remindAt === '' ? null : body.remindAt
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
  if (remindAt !== null && !isTime(remindAt)) throw new InputError('The reminder time is HH:MM, e.g. 20:00.')
  return { name, dose, unit, waterKg, archived, step: step === dose ? null : (step as number | null), remindAt: remindAt as string | null }
}

function checkAmount(amount: unknown) {
  if (typeof amount !== 'number' || !(amount > 0 && amount <= 100_000)) throw new InputError(t().supplements.amount)
  return amount
}

export function registerSupplementRoutes(app: Express, db: DatabaseSync) {
  const byId = (id: unknown) => {
    const row = db.prepare(`SELECT ${columns} FROM supplements WHERE id = ?`).get(Number(id))
    return row ? toSupplement(row) : undefined
  }

  function fail(res: Parameters<Parameters<Express['get']>[1]>[1], error: unknown) {
    if (error instanceof InputError) return res.status(400).json({ error: error.message })
    if ((error as { code?: string }).code === 'ERR_SQLITE_ERROR' && String((error as Error).message).startsWith('UNIQUE'))
      return res.status(400).json({ error: t().supplements.nameTaken })
    throw error
  }

  // Active supplements (?archived=1: the archived ones), with how often each was taken in the 28 days up to ?date.
  app.get('/api/supplements', (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localDate()
    const rows = db
      .prepare(
        `SELECT ${columns},
                (SELECT count(*) FROM supplement_intake i WHERE i.supplement_id = s.id AND i.date BETWEEN ? AND ?) AS days28,
                (SELECT count(*) FROM supplement_intake i WHERE i.supplement_id = s.id AND i.date BETWEEN ? AND ? AND i.amount >= s.dose) AS full28,
                (SELECT max(date) FROM supplement_intake i WHERE i.supplement_id = s.id AND i.date <= ?) AS lastTaken,
                (SELECT count(*) FROM supplement_intake i WHERE i.supplement_id = s.id) AS logged
           FROM supplements s WHERE archived = ? ORDER BY position, id`,
      )
      .all(addDays(date, -27), date, addDays(date, -27), date, date, req.query.archived === '1' ? 1 : 0)
    res.json(rows.map((row) => ({ ...toSupplement(row), days28: row.days28, full28: row.full28, lastTaken: row.lastTaken, logged: row.logged })))
  })

  app.post('/api/supplements', (req, res) => {
    try {
      const s = checkSupplement(req.body ?? {}, unitsOfSync(db))
      const position = Number(db.prepare('SELECT coalesce(max(position), 0) + 1 AS next FROM supplements').get()!.next)
      const { lastInsertRowid } = db
        .prepare('INSERT INTO supplements (name, dose, unit, water_kg, step, remind_at, archived, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(s.name, s.dose, s.unit, s.waterKg, s.step, s.remindAt, s.archived ? 1 : 0, position)
      res.status(201).json(byId(lastInsertRowid))
    } catch (error) {
      fail(res, error)
    }
  })

  // Takes only the fields to change.
  app.put('/api/supplements/:id', (req, res) => {
    const old = byId(req.params.id)
    if (!old) return res.status(404).json({ error: t().supplements.notFound })
    try {
      const s = checkSupplement(req.body ?? {}, unitsOfSync(db), old)
      db.prepare('UPDATE supplements SET name = ?, dose = ?, unit = ?, water_kg = ?, step = ?, remind_at = ?, archived = ? WHERE id = ?').run(
        s.name,
        s.dose,
        s.unit,
        s.waterKg,
        s.step,
        s.remindAt,
        s.archived ? 1 : 0,
        old.id,
      )
      res.json(byId(old.id))
    } catch (error) {
      fail(res, error)
    }
  })

  // A supplement that was ever taken is archived instead (its days stay: they count for the creatine water);
  // archived ones are deleted for good, with their days.
  app.delete('/api/supplements/:id', (req, res) => {
    const old = byId(req.params.id)
    if (!old) return res.status(404).json({ error: t().supplements.notFound })
    const logged = db.prepare('SELECT 1 FROM supplement_intake WHERE supplement_id = ? LIMIT 1').get(old.id)
    if (logged && !old.archived) {
      db.prepare('UPDATE supplements SET archived = 1 WHERE id = ?').run(old.id)
      return res.json({ archived: true })
    }
    db.prepare('DELETE FROM supplements WHERE id = ?').run(old.id)
    res.status(204).end()
  })

  // Today's card: the active supplements (and archived ones taken that day) with the amount taken on :date (null =
  // not taken), and the creatine state at the end of :date.
  app.get('/api/supplements/day/:date', (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    const items = db
      .prepare(
        `SELECT ${columns}, i.amount FROM supplements s
           LEFT JOIN supplement_intake i ON i.supplement_id = s.id AND i.date = ?
          WHERE s.archived = 0 OR i.amount IS NOT NULL ORDER BY s.position, s.id`,
      )
      .all(date)
      .map((row) => ({ ...toSupplement(row), amount: (row.amount as number | null) ?? null }))
    res.json({ date, items, creatine: waterLog(db).states(date) })
  })

  // Taken on :date: { amount } (default: the usual dose). Again replaces the amount.
  app.put('/api/supplements/:id/intake/:date', (req, res) => {
    const { date } = req.params
    const supplement = byId(req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    try {
      const amount = req.body?.amount === undefined || req.body.amount === null ? supplement.dose : checkAmount(req.body.amount)
      db.prepare(
        'INSERT INTO supplement_intake (supplement_id, date, amount) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET amount = excluded.amount',
      ).run(supplement.id, date, amount)
      res.json({ supplementId: supplement.id, date, amount })
    } catch (error) {
      fail(res, error)
    }
  })

  app.delete('/api/supplements/:id/intake/:date', (req, res) => {
    db.prepare('DELETE FROM supplement_intake WHERE supplement_id = ? AND date = ?').run(Number(req.params.id), req.params.date)
    res.status(204).end()
  })

  // "Log a period": { from, to, amount } takes it every day from..to (replacing those days' amounts);
  // amount null clears the days instead. For filling in what was taken before the app knew about it.
  app.post('/api/supplements/:id/period', (req, res) => {
    const supplement = byId(req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    const { from, to } = req.body ?? {}
    if (!isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: t().supplements.period })
    if (from < addDays(to, 1 - maxPeriodDays)) return res.status(400).json({ error: t().supplements.periodDays(maxPeriodDays) })
    try {
      const amount = req.body.amount === null ? null : req.body.amount === undefined ? supplement.dose : checkAmount(req.body.amount)
      const write =
        amount === null
          ? db.prepare('DELETE FROM supplement_intake WHERE supplement_id = ? AND date = ?')
          : db.prepare(
              'INSERT INTO supplement_intake (supplement_id, date, amount) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET amount = excluded.amount',
            )
      let days = 0
      inTransaction(db, () => {
        for (let date = from; date <= to; date = addDays(date, 1), days++) {
          if (amount === null) write.run(supplement.id, date)
          else write.run(supplement.id, date, amount)
        }
      })
      res.json({ supplementId: supplement.id, from, to, amount, days })
    } catch (error) {
      fail(res, error)
    }
  })

  // The days taken ?from..?to (default: the last 8 weeks up to today), and for a water-holding supplement the stores
  // and the water at the end of each date.
  app.get('/api/supplements/:id/intake', (req, res) => {
    const supplement = byId(req.params.id)
    if (!supplement) return res.status(404).json({ error: t().supplements.notFound })
    const to = isDate(req.query.to) ? req.query.to : localDate()
    const from = isDate(req.query.from) ? req.query.from : addDays(to, -55)
    if (from > to || from < addDays(to, -370)) return res.status(400).json({ error: 'At most a year, from before to.' })
    const days = db
      .prepare('SELECT date, amount FROM supplement_intake WHERE supplement_id = ? AND date BETWEEN ? AND ? ORDER BY date')
      .all(supplement.id, from, to)
    const water =
      supplement.waterKg === null
        ? null
        : waterLog(db)
            .saturations(supplement.id, from, to)
            .map(({ date, saturation }) => ({
              date,
              saturationPct: Math.round(saturation * 100),
              waterKg: Math.round(saturation * supplement.waterKg! * 100) / 100,
            }))
    res.json({ supplement, from, to, days, water })
  })
}

/** Per supplement taken in from..to (active ones, and archived ones taken then): days complete and days partial. */
export function supplementAdherence(db: DatabaseSync, from: string, to: string) {
  return db
    .prepare(
      `SELECT s.id, s.name, s.dose, s.unit,
              count(i.date) FILTER (WHERE i.amount >= s.dose) AS full,
              count(i.date) FILTER (WHERE i.amount < s.dose) AS partial
         FROM supplements s LEFT JOIN supplement_intake i ON i.supplement_id = s.id AND i.date BETWEEN ? AND ?
        GROUP BY s.id HAVING s.archived = 0 OR count(i.date) > 0 ORDER BY s.position, s.id`,
    )
    .all(from, to) as { id: number; name: string; dose: number; unit: string; full: number; partial: number }[]
}

export type DueSupplement = { id: number; name: string; dose: number; unit: string; amount: number }

/** Active supplements whose reminder time has come on date (time "HH:MM") without a complete dose, not reminded yet. */
export function dueSupplementReminders(db: DatabaseSync, date: string, time: string): DueSupplement[] {
  return db
    .prepare(
      `SELECT s.id, s.name, s.dose, s.unit, coalesce(i.amount, 0) AS amount FROM supplements s
         LEFT JOIN supplement_intake i ON i.supplement_id = s.id AND i.date = ?
        WHERE s.archived = 0 AND s.remind_at IS NOT NULL AND s.remind_at <= ? AND coalesce(i.amount, 0) < s.dose
          AND NOT EXISTS (SELECT 1 FROM supplement_reminders_sent r WHERE r.date = ? AND r.supplement_id = s.id)
        ORDER BY s.position, s.id`,
    )
    .all(date, time, date) as DueSupplement[]
}

export function markSupplementRemindersSent(db: DatabaseSync, date: string, ids: number[], at: string) {
  const insert = db.prepare('INSERT OR IGNORE INTO supplement_reminders_sent (date, supplement_id, sent_at) VALUES (?, ?, ?)')
  inTransaction(db, () => ids.forEach((id) => insert.run(date, id, at)))
}
