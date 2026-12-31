// Reminders via ntfy (optional, off by default): "no weigh-in by 10:00", "nothing logged by 20:00", and per time of day
// with a reminder time its supplements not complete, "Lunch: Omega-3: 1 of 2 capsules so far"
// (supplements/slots.ts).
// The settings, and a once-a-minute check in the server process: for every person (not disabled), on an EntityManager
// of their own (owner.ts userEm), with their settings and in their language (request-locale.ts storedLocale: 'auto' is
// English, as there is no request). The routes (GET/PUT /api/reminders, POST /api/reminders/test) are in
// reminders.routes.ts, ntfy itself in ntfy.ts, the tables in entities.ts.
import type { SqlEntityManager } from '@mikro-orm/sql'
import { localDate, localTime } from '../../shared/dates.ts'
import { loggedOrComplete } from '../diary/index.ts'
import { t } from '../../shared/i18n/index.ts'
import type { Orm } from '../platform/orm.ts'
import { storedLocale, withLocale } from '../settings/index.ts'
import { dueSlotReminders, markSlotReminderSent, type DueSlot } from '../supplements/index.ts'
import { trainingDates } from '../training/index.ts'
import { formatNumber } from '../../shared/units.ts'
import { hasWeighIn } from '../body/index.ts'
import { userEm } from '../platform/owner.ts'
import { activeUsers } from '../platform/users.ts'
import type { EntityManager } from '@mikro-orm/core'
import { ReminderSent, ReminderSettings } from './entities.ts'
import { ntfyAllowed, sendNtfy, type NtfyEnv, type NtfyMessage } from './ntfy.ts'

export type ReminderSettings = {
  enabled: boolean
  serverUrl: string | null
  topic: string
  weighInBy: string | null
  loggedBy: string | null
}

const defaults: ReminderSettings = { enabled: false, serverUrl: null, topic: 'training', weighInBy: '10:00', loggedBy: '20:00' }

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

/** Stores the person's settings, all of them. */
export async function saveReminderSettings(em: EntityManager, { enabled, serverUrl, topic, weighInBy, loggedBy }: ReminderSettings) {
  const row = { enabled: enabled ? 1 : 0, serverUrl, topic, weighInBy, loggedBy }
  await em.upsert(ReminderSettings, row, { onConflictFields: ['userId'] }) // the person's row, by user_id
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
  if (kind === 'weighIn') return !(await hasWeighIn(em, date))
  return !(await loggedOrComplete(em, date))
}

async function markReminderSent(em: EntityManager, date: string, kind: Kind, at: string) {
  // INSERT OR IGNORE (the query builder: em.insert has no ON CONFLICT DO NOTHING)
  const insert = (em as SqlEntityManager).createQueryBuilder(ReminderSent).insert({ date, kind, sentAt: at }).onConflict(['userId', 'date', 'kind']).ignore()
  await insert.applyFilters()
  await insert.execute('run')
}

export type ReminderOptions = { fetch?: typeof fetch; env?: NtfyEnv; log?: (message: string) => void }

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
    if (!settings.enabled || !url || !ntfyAllowed(env, url)) return // (a server listed no more: nothing goes there)
    const date = localDate(now)
    const time = localTime(now)
    const times: Record<Kind, string | null> = { weighIn: settings.weighInBy, logged: settings.loggedBy }

    /** Sends one reminder and notes that it went out; a failure is logged (once a day) and tried again next minute. */
    const sendOne = async (reminder: string, compose: () => NtfyMessage, markSent: () => Promise<void>) => {
      try {
        await sendNtfy(fetcher, env, url, settings.topic, compose())
        await markSent()
      } catch (error) {
        const key = `${userId} ${date} ${reminder}`
        if (failedLogged.has(key)) return
        failedLogged.add(key)
        log(`reminders: could not send the ${reminder} reminder to ${url}: ${(error as Error).message}`)
      }
    }

    for (const kind of kinds) {
      const at = times[kind]
      if (!at || time < at) continue
      if (await em.findOne(ReminderSent, { date, kind })) continue
      if (!(await due(em, kind, date))) continue
      await sendOne(
        kind,
        () => message(kind),
        () => markReminderSent(em, date, kind, now.toISOString()),
      )
    }
    for (const slot of await dueSlotReminders(em, date, time, now, trainingDates)) {
      await sendOne(
        `${slot.slot} supplement`,
        () => supplementMessage(slot),
        () => markSlotReminderSent(em, date, slot.slot, now.toISOString()),
      )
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
  if (!settings.enabled || !url || !ntfyAllowed(env, url)) return false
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
