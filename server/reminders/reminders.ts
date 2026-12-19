// Reminders via ntfy (optional, off by default): "no weigh-in by 10:00", "nothing logged by 20:00", and per time of day
// with a reminder time its supplements not complete, "Lunch: Omega-3: 1 of 2 capsules so far"
// (supplements/supplements.ts).
// GET/PUT /api/reminders, POST /api/reminders/test, and a once-a-minute check in the server process: for every person
// (not disabled), on an EntityManager of their own (owner.ts userEm), with their settings and in their language
// (request-locale.ts storedLocale: 'auto' is English, as there is no request).
import type { Express } from 'express'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { localDate } from '../../shared/dates.ts'
import { DayStatus, DiaryEntry } from '../diary/index.ts'
import { t } from '../../shared/i18n/index.ts'
import type { Orm } from '../platform/orm.ts'
import { requestEm } from '../platform/request-em.ts'
import { storedLocale, withLocale } from '../settings/index.ts'
import { dueSlotReminders, markSlotReminderSent, type DueSlot } from '../supplements/index.ts'
import { trainingDates } from '../training/index.ts'
import { formatNumber } from '../../shared/units.ts'
import { Weight } from '../body/index.ts'
import { userEm } from '../platform/owner.ts'
import { activeUsers } from '../platform/users.ts'
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'
import { DayType, FlagType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/**
 * One row per person (user_id unique): their ntfy settings. Times are local "HH:MM" (TZ of the server); NULL switches
 * that reminder off. id is the row's number, nothing refers to it (the first user's row, from before there were
 * people, is id 1).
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
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'reminder_settings_user_unique', properties: ['userId'] }],
})

/** Reminders sent, so each goes out at most once a day. */
export const ReminderSent = defineEntity({
  name: 'ReminderSent',
  tableName: 'reminders_sent',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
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

export async function reminderSettings(em: EntityManager): Promise<ReminderSettings> {
  const row = await em.findOne(ReminderSettings, {}) // the person's one (the owner filter)
  if (!row) return { ...defaults }
  return {
    enabled: row.enabled === 1,
    serverUrl: row.serverUrl ?? null,
    topic: String(row.topic),
    weighInBy: row.weighInBy ?? null,
    loggedBy: row.loggedBy ?? null,
  }
}

type Env = { NTFY_URL?: string; NTFY_TOKEN?: string; APP_URL?: string }

/**
 * A header value as ntfy takes it: plain ASCII as it is, else RFC 2047 encoded ("Ernährungstagebuch", a
 * time of day named "Frühstück"): fetch sends header values as Latin-1 and refuses characters beyond it.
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

/** Titled by the time: "Lunch", "Omega-3: 1 of 2 capsules so far · Vitamin D3: not taken yet". */
function supplementMessage(due: DueSlot) {
  const { reminders } = t()
  const number = (value: number) => formatNumber(value, { digits: 2 })
  const parts = due.supplements.map((s) =>
    s.amount > 0 ? reminders.soFar(s.name, number(s.amount), number(s.dose), reminders.unit(s.unit, s.dose)) : reminders.notTaken(s.name),
  )
  return { title: due.name, text: parts.join(' · '), tags: 'pill' }
}

/** Whether the reminder of kind is due on date: nothing weighed in / nothing logged (and the day not marked complete). */
async function due(em: EntityManager, kind: Kind, date: string) {
  if (kind === 'weighIn') return !(await em.findOne(Weight, { date }))
  const logged = (await em.find(DiaryEntry, { date }, { limit: 1 })).length > 0
  const complete = (await em.findOne(DayStatus, { date }))?.complete === 1
  return !logged && !complete
}

export type ReminderOptions = { fetch?: typeof fetch; env?: Env; log?: (message: string) => void }

/**
 * The check that runs once a minute: sends each person's due reminders once per day. A failed send is logged (once
 * per person, reminder and day) and tried again next minute; it never throws, and one person's failure doesn't keep
 * the others' from going out. Each person's check reads and writes on an EntityManager of their own (it runs outside
 * any request).
 */
export function reminderChecker(orm: Orm, options: ReminderOptions = {}) {
  const fetcher = options.fetch ?? fetch
  const env = options.env ?? process.env
  const log = options.log ?? console.error
  const failedLogged = new Set<string>()
  let busy = false

  return async function check(now = new Date()) {
    if (busy) return // a slow ntfy must not lead to two sends
    busy = true
    try {
      for (const user of await activeUsers(orm.em.fork())) {
        try {
          const em = userEm(orm, user.id)
          // The messages in the person's language; the locale follows the awaits in send().
          await withLocale(await storedLocale(em), () => send(em, user.id, now))
        } catch (error) {
          log(`reminders: check failed for ${user.username}: ${(error as Error).message}`)
        }
      }
    } catch (error) {
      log(`reminders: check failed: ${(error as Error).message}`)
    } finally {
      busy = false
    }
  }

  async function send(em: EntityManager, userId: string, now: Date) {
    const settings = await reminderSettings(em)
    const url = settings.serverUrl ?? env.NTFY_URL
    if (!settings.enabled || !url) return
    const { date, time } = localDateTime(now)
    const times: Record<Kind, string | null> = { weighIn: settings.weighInBy, logged: settings.loggedBy }
    for (const kind of kinds) {
      const at = times[kind]
      if (!at || time < at) continue
      if (await em.findOne(ReminderSent, { date, kind })) continue
      if (!(await due(em, kind, date))) continue
      try {
        await sendNtfy(fetcher, env, url, settings.topic, message(kind))
        // INSERT OR IGNORE (the query builder: em.insert has no ON CONFLICT DO NOTHING)
        const insert = (em as SqlEntityManager)
          .createQueryBuilder(ReminderSent)
          .insert({ date, kind, sentAt: now.toISOString() })
          .onConflict(['userId', 'date', 'kind'])
          .ignore()
        await insert.applyFilters()
        await insert.execute('run')
      } catch (error) {
        if (failedLogged.has(`${userId} ${date} ${kind}`)) continue
        failedLogged.add(`${userId} ${date} ${kind}`)
        log(`reminders: could not send the ${kind} reminder to ${url}: ${(error as Error).message}`)
      }
    }
    for (const due of await dueSlotReminders(em, date, time, now, trainingDates)) {
      try {
        await sendNtfy(fetcher, env, url, settings.topic, supplementMessage(due))
        await markSlotReminderSent(em, date, due.slot, now.toISOString())
      } catch (error) {
        if (failedLogged.has(`${userId} ${date} supplements ${due.slot}`)) continue
        failedLogged.add(`${userId} ${date} supplements ${due.slot}`)
        log(`reminders: could not send the ${due.slot} supplement reminder to ${url}: ${(error as Error).message}`)
      }
    }
  }
}

/**
 * Sends one message to the reminders' ntfy topic of em's person, if their reminders are switched on; false when they
 * aren't. Throws when ntfy can't be reached.
 */
export async function notify(em: EntityManager, message: { title: string; text: string; tags?: string }, options: ReminderOptions = {}) {
  const settings = await reminderSettings(em)
  const env = options.env ?? process.env
  const url = settings.serverUrl ?? env.NTFY_URL
  if (!settings.enabled || !url) return false
  await sendNtfy(options.fetch ?? fetch, env, url, settings.topic, { tags: 'warning', ...message })
  return true
}

/**
 * Sends a message about the instance (a failed food import) to every admin who is not disabled, each through their own
 * reminder settings and in their own language: message makes it in the locale it is called in. Tries every admin;
 * throws the first failure after that. Returns how many it was sent to.
 */
export async function notifyAdmins(orm: Orm, message: () => { title: string; text: string; tags?: string }, options: ReminderOptions = {}) {
  let sent = 0
  const failures: unknown[] = []
  for (const user of await activeUsers(orm.em.fork())) {
    if (user.role !== 'admin') continue
    try {
      const em = userEm(orm, user.id)
      const locale = await storedLocale(em)
      if (await notify(em, withLocale(locale, message), options)) sent++
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length) throw failures[0]
  return sent
}

/** Starts the once-a-minute check; returns a function that stops it. */
export function startReminders(orm: Orm, options: ReminderOptions = {}) {
  const check = reminderChecker(orm, options)
  const timer = setInterval(() => void check(), 60_000)
  timer.unref() // never keeps the process alive on its own
  return () => clearInterval(timer)
}

export function registerReminderRoutes(app: Express, options: ReminderOptions = {}) {
  const env = () => options.env ?? process.env

  // The settings plus the server URL from the environment (used while serverUrl is empty).
  app.get('/api/reminders', async (_req, res) => {
    res.json({ ...(await reminderSettings(requestEm())), defaultServerUrl: env().NTFY_URL ?? null })
  })

  // Takes all settings or just the ones to change.
  app.put('/api/reminders', async (req, res) => {
    const em = requestEm()
    const settings = { ...(await reminderSettings(em)), ...req.body }
    if (typeof settings.enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be true or false.' })
    if (settings.serverUrl === '') settings.serverUrl = null
    if (settings.serverUrl !== null && !/^https?:\/\/\S+$/.test(String(settings.serverUrl))) return res.status(400).json({ error: t().reminders.serverUrl })
    if (typeof settings.topic !== 'string' || !/^[-_A-Za-z0-9]{1,64}$/.test(settings.topic)) return res.status(400).json({ error: t().reminders.topic })
    for (const field of ['weighInBy', 'loggedBy'] as const) {
      if (settings[field] === '') settings[field] = null
      if (settings[field] !== null && !isTime(settings[field])) return res.status(400).json({ error: 'Times are HH:MM, e.g. 10:00.' })
    }
    await em.upsert(
      ReminderSettings,
      {
        enabled: settings.enabled ? 1 : 0,
        serverUrl: settings.serverUrl,
        topic: settings.topic,
        weighInBy: settings.weighInBy,
        loggedBy: settings.loggedBy,
      },
      { onConflictFields: ['userId'] }, // the person's row, by user_id
    )
    res.json({ ...(await reminderSettings(em)), defaultServerUrl: env().NTFY_URL ?? null })
  })

  // Sends a test message with the saved settings (also while switched off).
  app.post('/api/reminders/test', async (_req, res) => {
    const em = requestEm()
    const settings = await reminderSettings(em)
    const url = settings.serverUrl ?? env().NTFY_URL
    if (!url) return res.status(400).json({ error: t().reminders.serverFirst })
    try {
      // in the language the reminders will come in (the stored one), not the request's
      const text = withLocale(await storedLocale(em), () => t().reminders.test)
      await sendNtfy(options.fetch ?? fetch, env(), url, settings.topic, { title: 'Pumpernickel', text, tags: 'white_check_mark' })
      res.json({ ok: true })
    } catch (error) {
      res.status(502).json({ error: t().reminders.unreachable(url, (error as Error).message) })
    }
  })
}
