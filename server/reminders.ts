// Reminders via ntfy (optional, off by default): "no weigh-in by 10:00", "nothing logged by 20:00", and per supplement
// with a reminder time "Omega-3: 1 of 2 capsules so far" (supplements.ts; those due at once go in one message).
// GET/PUT /api/reminders, POST /api/reminders/test, and a once-a-minute check in the server process.
// The texts are in the stored language (request-locale.ts storedLocale: 'auto' is English, as there is no request).
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { localDate } from './dates.ts'
import { t } from './i18n/index.ts'
import { storedLocaleSync, withLocale } from './request-locale.ts'
import { dueSupplementReminders, markSupplementRemindersSent, type DueSupplement } from './supplements.ts'
import { formatNumber } from './units.ts'
import { ormOn } from './orm.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType } from './orm-types.ts'

/**
 * One row (id 1): the ntfy settings. Times are local "HH:MM" (TZ of the server); NULL switches that reminder off.
 * id is autoincrement only because SQLite's INTEGER PRIMARY KEY always is; the row is always written as id 1.
 */
export const ReminderSettings = defineEntity({
  name: 'ReminderSettings',
  tableName: 'reminder_settings',
  properties: {
    id: p.integer().primary().autoincrement(),
    enabled: p.type(FlagType).default(0),
    serverUrl: p.text().nullable(), // NULL = NTFY_URL from the environment
    topic: p.text().default('training'),
    weighInBy: p.text().nullable().default('10:00'),
    loggedBy: p.text().nullable().default('20:00'),
  },
  checks: [{ name: 'reminder_settings_id_check', expression: 'id = 1' }],
})

/** Reminders sent, so each goes out at most once a day. */
export const ReminderSent = defineEntity({
  name: 'ReminderSent',
  tableName: 'reminders_sent',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD, local
    kind: p.text().primary(), // 'weighIn' or 'logged'
    sentAt: p.text(), // ISO timestamp
  },
  checks: [{ name: 'reminders_sent_kind_check', expression: "kind IN ('weighIn', 'logged')" }],
})

export const reminderTables = ['reminder_settings', 'reminders_sent']

export type ReminderSettings = {
  enabled: boolean
  serverUrl: string | null
  topic: string
  weighInBy: string | null
  loggedBy: string | null
}

const defaults: ReminderSettings = { enabled: false, serverUrl: null, topic: 'training', weighInBy: '10:00', loggedBy: '20:00' }
const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const pad = (n: number) => String(n).padStart(2, '0')

/** Local date "YYYY-MM-DD" and time "HH:MM" of a moment (the server's TZ, Europe/Berlin in docker-compose). */
export function localDateTime(now: Date) {
  return {
    date: localDate(now),
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}

export function reminderSettings(db: DatabaseSync): ReminderSettings {
  const row = db.prepare('SELECT * FROM reminder_settings WHERE id = 1').get()
  if (!row) return { ...defaults }
  return {
    enabled: row.enabled === 1,
    serverUrl: (row.server_url as string | null) ?? null,
    topic: String(row.topic),
    weighInBy: (row.weigh_in_by as string | null) ?? null,
    loggedBy: (row.logged_by as string | null) ?? null,
  }
}

type Env = { NTFY_URL?: string; NTFY_TOKEN?: string; APP_URL?: string }

/**
 * A header value as ntfy takes it: plain ASCII as it is, else RFC 2047 encoded ("Ernährungstagebuch", a supplement
 * named "Eisen–Präparat"): fetch sends header values as Latin-1 and refuses characters beyond it.
 */
const headerText = (text: string) => (/^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`)

/** Posts one message to ntfy. Throws when ntfy can't be reached or refuses it. */
async function sendNtfy(fetcher: typeof fetch, env: Env, url: string, topic: string, message: { title: string; text: string; tags: string }) {
  const headers: Record<string, string> = { Title: headerText(message.title), Tags: message.tags }
  if (env.APP_URL) headers.Click = env.APP_URL // tapping the notification opens the app
  if (env.NTFY_TOKEN) headers.Authorization = `Bearer ${env.NTFY_TOKEN}`
  const response = await fetcher(`${url.replace(/\/+$/, '')}/${encodeURIComponent(topic)}`, {
    method: 'POST',
    headers,
    body: message.text,
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`ntfy answered ${response.status}`)
}

const kinds = ['weighIn', 'logged'] as const
type Kind = (typeof kinds)[number]

/** The message of a reminder, in the language now. */
const message = (kind: Kind) => ({ ...t().reminders[kind], tags: kind === 'weighIn' ? 'scales' : 'fork_and_knife' })

/** "Creatine: not taken yet · Omega-3: 1 of 2 capsules so far". */
function supplementMessage(due: DueSupplement[]) {
  const { reminders } = t()
  const number = (value: number) => formatNumber(value, { digits: 2 })
  const parts = due.map((s) =>
    s.amount > 0
      ? reminders.soFar(s.name, number(s.amount), number(s.dose), reminders.unit(s.unit, s.dose))
      : reminders.notTaken(s.name),
  )
  return { title: due.length === 1 ? due[0].name : reminders.supplements, text: parts.join(' · '), tags: 'pill' }
}

/** Whether the reminder of kind is due on date: nothing weighed in / nothing logged (and the day not marked complete). */
function due(db: DatabaseSync, kind: Kind, date: string) {
  if (kind === 'weighIn') return !db.prepare('SELECT 1 FROM weights WHERE date = ?').get(date)
  const logged = db.prepare('SELECT 1 FROM diary_entries WHERE date = ? LIMIT 1').get(date)
  const complete = db.prepare('SELECT complete FROM day_status WHERE date = ?').get(date)?.complete === 1
  return !logged && !complete
}

export type ReminderOptions = { fetch?: typeof fetch; env?: Env; log?: (message: string) => void }

/**
 * The check that runs once a minute: sends each due reminder once per day. A failed send is logged (once per
 * reminder and day) and tried again next minute; it never throws.
 */
export function reminderChecker(db: DatabaseSync, options: ReminderOptions = {}) {
  const fetcher = options.fetch ?? fetch
  const env = options.env ?? process.env
  const log = options.log ?? console.error
  const failedLogged = new Set<string>()
  let busy = false

  return async function check(now = new Date()) {
    if (busy) return // a slow ntfy must not lead to two sends
    busy = true
    try {
      // The messages in the stored language; the locale follows the awaits in send().
      await withLocale(storedLocaleSync(db), () => send(now))
    } catch (error) {
      log(`reminders: check failed: ${(error as Error).message}`)
    } finally {
      busy = false
    }
  }

  async function send(now: Date) {
    const settings = reminderSettings(db)
    const url = settings.serverUrl ?? env.NTFY_URL
    if (!settings.enabled || !url) return
    const { date, time } = localDateTime(now)
    const times: Record<Kind, string | null> = { weighIn: settings.weighInBy, logged: settings.loggedBy }
    for (const kind of kinds) {
      const at = times[kind]
      if (!at || time < at) continue
      if (db.prepare('SELECT 1 FROM reminders_sent WHERE date = ? AND kind = ?').get(date, kind)) continue
      if (!due(db, kind, date)) continue
      try {
        await sendNtfy(fetcher, env, url, settings.topic, message(kind))
        db.prepare('INSERT OR IGNORE INTO reminders_sent (date, kind, sent_at) VALUES (?, ?, ?)').run(date, kind, now.toISOString())
      } catch (error) {
        if (failedLogged.has(`${date} ${kind}`)) continue
        failedLogged.add(`${date} ${kind}`)
        log(`reminders: could not send the ${kind} reminder to ${url}: ${(error as Error).message}`)
      }
    }
    const supplements = await dueSupplementReminders(ormOn(db).em.fork(), date, time) // TEMP(orm-port 1b): until reminders.ts is ported
    if (supplements.length) {
      try {
        await sendNtfy(fetcher, env, url, settings.topic, supplementMessage(supplements))
        await markSupplementRemindersSent(ormOn(db).em.fork(), date, supplements.map((s) => s.id), now.toISOString())
      } catch (error) {
        if (!failedLogged.has(`${date} supplements`)) {
          failedLogged.add(`${date} supplements`)
          log(`reminders: could not send the supplement reminder to ${url}: ${(error as Error).message}`)
        }
      }
    }
  }
}

/**
 * Sends one message to the reminders' ntfy topic, if the reminders are switched on (e.g. a failed food import);
 * false when they aren't. Throws when ntfy can't be reached.
 */
export async function notify(db: DatabaseSync, message: { title: string; text: string; tags?: string }, options: ReminderOptions = {}) {
  const settings = reminderSettings(db)
  const env = options.env ?? process.env
  const url = settings.serverUrl ?? env.NTFY_URL
  if (!settings.enabled || !url) return false
  await sendNtfy(options.fetch ?? fetch, env, url, settings.topic, { tags: 'warning', ...message })
  return true
}

/** Starts the once-a-minute check; returns a function that stops it. */
export function startReminders(db: DatabaseSync, options: ReminderOptions = {}) {
  const check = reminderChecker(db, options)
  const timer = setInterval(() => void check(), 60_000)
  timer.unref() // never keeps the process alive on its own
  return () => clearInterval(timer)
}

export function registerReminderRoutes(app: Express, db: DatabaseSync, options: ReminderOptions = {}) {
  const env = () => options.env ?? process.env

  // The settings plus the server URL from the environment (used while serverUrl is empty).
  app.get('/api/reminders', (_req, res) => {
    res.json({ ...reminderSettings(db), defaultServerUrl: env().NTFY_URL ?? null })
  })

  // Takes all settings or just the ones to change.
  app.put('/api/reminders', (req, res) => {
    const settings = { ...reminderSettings(db), ...req.body }
    if (typeof settings.enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be true or false.' })
    if (settings.serverUrl === '') settings.serverUrl = null
    if (settings.serverUrl !== null && !/^https?:\/\/\S+$/.test(String(settings.serverUrl)))
      return res.status(400).json({ error: t().reminders.serverUrl })
    if (typeof settings.topic !== 'string' || !/^[-_A-Za-z0-9]{1,64}$/.test(settings.topic))
      return res.status(400).json({ error: t().reminders.topic })
    for (const field of ['weighInBy', 'loggedBy'] as const) {
      if (settings[field] === '') settings[field] = null
      if (settings[field] !== null && !isTime(settings[field])) return res.status(400).json({ error: 'Times are HH:MM, e.g. 10:00.' })
    }
    db.prepare(
      `INSERT INTO reminder_settings (id, enabled, server_url, topic, weigh_in_by, logged_by) VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, server_url = excluded.server_url, topic = excluded.topic,
                                      weigh_in_by = excluded.weigh_in_by, logged_by = excluded.logged_by`,
    ).run(settings.enabled ? 1 : 0, settings.serverUrl, settings.topic, settings.weighInBy, settings.loggedBy)
    res.json({ ...reminderSettings(db), defaultServerUrl: env().NTFY_URL ?? null })
  })

  // Sends a test message with the saved settings (also while switched off).
  app.post('/api/reminders/test', async (_req, res) => {
    const settings = reminderSettings(db)
    const url = settings.serverUrl ?? env().NTFY_URL
    if (!url) return res.status(400).json({ error: t().reminders.serverFirst })
    try {
      // in the language the reminders will come in (the stored one), not the request's
      const text = withLocale(storedLocaleSync(db), () => t().reminders.test)
      await sendNtfy(options.fetch ?? fetch, env(), url, settings.topic, { title: 'Pumpernickel', text, tags: 'white_check_mark' })
      res.json({ ok: true })
    } catch (error) {
      res.status(502).json({ error: t().reminders.unreachable(url, (error as Error).message) })
    }
  })
}
