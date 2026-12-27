// The reminders' routes (reminders.ts reads the settings and sends): GET/PUT /api/reminders, the settings, and
// POST /api/reminders/test, a test message; with the check of the times they are sent.
import type { Express } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { storedLocale, withLocale } from '../settings/index.ts'
import { ReminderSettings } from './entities.ts'
import { ntfyAllowed, reminderSettings, sendNtfy, type ReminderOptions } from './reminders.ts'

const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

export function registerReminderRoutes(app: Express, options: ReminderOptions = {}) {
  const env = () => options.env ?? process.env

  // The settings plus the server URL from the environment (used while serverUrl is empty).
  app.get('/api/reminders', async (_req, res) => {
    res.json({ ...(await reminderSettings(requestEm())), defaultServerUrl: env().NTFY_URL ?? null })
  })

  // Takes all settings or just the ones to change.
  app.put('/api/reminders', async (req, res) => {
    const em = requestEm()
    const stored = await reminderSettings(em)
    const settings = { ...stored, ...req.body }
    if (typeof settings.enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be true or false.' })
    if (settings.serverUrl === '') settings.serverUrl = null
    if (settings.serverUrl !== null && !/^https?:\/\/\S+$/.test(String(settings.serverUrl))) return res.status(400).json({ error: t().reminders.serverUrl })
    // (A stored server listed no more must not keep them from being switched off.)
    const checkServer = settings.enabled || settings.serverUrl !== stored.serverUrl
    if (settings.serverUrl !== null && checkServer && !ntfyAllowed(env(), String(settings.serverUrl)))
      return res.status(400).json({ error: t().reminders.notAllowed })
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
    if (!ntfyAllowed(env(), url)) return res.status(400).json({ error: t().reminders.notAllowed })
    try {
      // in the language the reminders will come in (the stored one), not the request's
      const text = withLocale(await storedLocale(em), () => t().reminders.test)
      await sendNtfy(options.fetch ?? fetch, env(), url, settings.topic, { title: 'Pumpernickel', text, tags: 'white_check_mark' })
      res.json({ ok: true })
    } catch (error) {
      // Only that it failed, never what the other server answered or why (the log is the admin's).
      const log = options.log ?? console.error
      log(`reminders: the test message to ${url} failed: ${(error as Error).message}`)
      res.status(502).json({ error: t().reminders.unreachable(url) })
    }
  })
}
