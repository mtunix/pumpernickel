// The work done outside requests, with several people: the reminder check, completing past days and the food import's
// failure notice run once per person, each with their own settings, data and language, and never mix them up; a
// disabled person gets none. On one database.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from './app.ts'
import { startUser } from './start.ts'
import { startCompletingPastDays } from './diary/diary.ts'
import { DayStatus } from './diary/entities.ts'
import { foodCountry } from './food-data/countries.ts'
import { fakeImports } from './food-data/fake-import.ts'
import { createFoodImportRunner } from './food-data/import-runner.ts'
import { t } from '../shared/i18n/index.ts'
import type { Locale } from '../shared/locale.ts'
import { userEm } from './platform/owner.ts'
import { notifyAdmins, reminderChecker } from './reminders/reminders.ts'
import { ReminderSent } from './reminders/entities.ts'
import { withLocale } from './settings/request-locale.ts'
import { signedInCookie, testDatabase } from './testing/test-databases.ts'
import { createUser, firstUserId, User } from './platform/users.ts'

// Tests run with TZ=Europe/Berlin (vite.config.ts).
const at = (localTime: string, date = '2026-11-10') => new Date(`${date}T${localTime}:00+01:00`)
const inLocale = <T>(locale: Locale, message: () => T) => withLocale(locale, message)
/** Messages by where they went (the people are gone through in the order they were made, which ties may change). */
const byUrl = <T extends { url: string }>(messages: T[]) => [...messages].sort((a, b) => a.url.localeCompare(b.url))

// The ntfy servers saved here are ones the admin lists (NTFY_SERVERS, reminders.ts; the routes read process.env).
beforeEach(() => void vi.stubEnv('NTFY_SERVERS', 'http://ntfy.bea'))
afterEach(() => void vi.unstubAllEnvs())

describe('as several people', () => {
  /**
   * Ann (the first user, an admin, German), Bea (a member, English), Cid (an admin, disabled) and Dan (an admin,
   * English), each with reminders on, a topic and server of their own, and a supplement due at 20:00.
   */
  async function people(more?: (as: (name: string) => { post: (path: string, body: object) => unknown }) => Promise<void>) {
    const { orm } = await testDatabase()
    const app = createApp(orm) // signing in (AUTH=accounts): each person through a session of theirs
    const ann = await firstUserId(orm.em.fork())
    const ids: Record<string, string> = { ann }
    for (const [name, role] of [
      ['bea', 'member'],
      ['cid', 'admin'],
      ['dan', 'admin'],
    ] as const) {
      ids[name] = await createUser(orm.em.fork(), { username: name, displayName: name, role })
      await startUser(userEm(orm, ids[name]))
    }
    const cookies: Record<string, string> = {}
    for (const name of Object.keys(ids)) cookies[name] = await signedInCookie(orm, ids[name])
    const as = (name: string) => ({
      put: (path: string, body: object) =>
        request(app)
          .put(path)
          .set('Cookie', cookies[name])
          .send(body)
          .expect((r) => expect(r.status).toBeLessThan(300)),
      post: (path: string, body: object) =>
        request(app)
          .post(path)
          .set('Cookie', cookies[name])
          .send(body)
          .expect((r) => expect(r.status).toBeLessThan(300)),
    })
    const setups = {
      ann: { language: 'de-DE', reminders: { topic: 'ann', weighInBy: '10:00' }, supplement: ['Ann Omega-3', 2, 'capsule', 1] },
      bea: {
        language: 'en-GB',
        reminders: { topic: 'bea', serverUrl: 'http://ntfy.bea', weighInBy: '11:00', loggedBy: null },
        supplement: ['Bea Zinc', 10, 'mg', 3],
      },
      cid: { language: 'en-GB', reminders: { topic: 'cid', weighInBy: '10:00' }, supplement: ['Cid Iron', 5, 'mg', 1] },
      dan: { language: 'en-US', reminders: { topic: 'dan', weighInBy: null, loggedBy: null }, supplement: ['Dan Fish oil', 2, 'capsule', 1] },
    } as const
    for (const [name, setup] of Object.entries(setups)) {
      await as(name).put('/api/settings', { language: setup.language })
      await as(name).put('/api/reminders', { enabled: true, ...setup.reminders })
      const [supplement, dose, unit, taken] = setup.supplement
      const { id } = (await as(name).post('/api/supplements', { name: supplement, dose, unit, slot: 'dinner' })).body
      await as(name).put('/api/supplements/slots/dinner', { remindBy: '20:00' })
      await as(name).put(`/api/supplements/${id}/intake/2026-11-10`, { amount: taken })
    }
    await more?.(as) // (a disabled person can't sign in: what is theirs is written before)
    await orm.em.fork().nativeUpdate(User, { id: ids.cid }, { disabledAt: '2026-11-01T00:00:00.000Z' })
    const sent: { url: string; title: string; text: string }[] = []
    const fetch = (async (url: string, init: RequestInit) => {
      const title = String((init.headers as Record<string, string>).Title)
      sent.push({ url, title: title.startsWith('=?UTF-8?B?') ? Buffer.from(title.slice(10, -2), 'base64').toString() : title, text: String(init.body) })
      return new Response('', { status: 200 })
    }) as unknown as typeof globalThis.fetch
    const env = { NTFY_URL: 'http://ntfy.local', NTFY_SERVERS: 'http://ntfy.bea' }
    return { orm, app, ids, as, sent, fetch, env }
  }

  test("reminders: each person's at their own time, topic and server, in their language, with their own numbers; none for the disabled", async () => {
    const { orm, ids, sent, fetch, env } = await people()
    const logs: string[] = []
    const check = reminderChecker(orm, { fetch, env, log: (message) => logs.push(message) })
    const de = (fn: () => { title: string; text: string }) => inLocale('de-DE', fn)
    const en = (fn: () => { title: string; text: string }) => inLocale('en-GB', fn)

    await check(at('10:00'))
    expect(sent).toEqual([{ url: 'http://ntfy.local/ann', ...de(() => t().reminders.weighIn) }])
    await check(at('11:00'))
    expect(sent.slice(1)).toEqual([{ url: 'http://ntfy.bea/bea', ...en(() => t().reminders.weighIn) }])
    await check(at('20:00'))
    expect(byUrl(sent.slice(2))).toEqual([
      { url: 'http://ntfy.bea/bea', title: 'Dinner', text: 'Bea Zinc: 3 of 10 mg so far' },
      { url: 'http://ntfy.local/ann', ...de(() => t().reminders.logged) },
      {
        url: 'http://ntfy.local/ann',
        title: 'Abendessen',
        text: inLocale('de-DE', () => t().reminders.soFar('Ann Omega-3', '1', '2', t().reminders.unit('capsule', 2))),
      },
      { url: 'http://ntfy.local/dan', title: 'Dinner', text: 'Dan Fish oil: 1 of 2 capsules so far' },
    ])
    // Once a day each: a later check sends nothing again.
    await check(at('21:00'))
    expect(sent).toHaveLength(6)
    expect(logs).toEqual([])
    // What was sent is each person's own record; nothing for the disabled one.
    for (const [name, kinds] of [
      ['ann', ['logged', 'weighIn']],
      ['bea', ['weighIn']],
      ['cid', []],
      ['dan', []],
    ] as const)
      expect(
        (await userEm(orm, ids[name]).find(ReminderSent, {}, { orderBy: { kind: 'asc' } })).map((row) => row.kind),
        name,
      ).toEqual(kinds)
  })

  test("completing past days: each person's own days, from their own diary; not the disabled person's", async () => {
    const { orm, ids } = await people(async (as) => {
      for (const [name, date] of [
        ['ann', '2026-11-08'],
        ['bea', '2026-11-09'],
        ['cid', '2026-11-07'],
        ['dan', '2026-11-06'],
      ])
        await as(name).post(`/api/days/${date}/diary`, { meal: 'lunch', quick: { name: `${name}'s lunch`, nutrients: { kcal: 500 } } })
    })
    const stop = await startCompletingPastDays(orm) // runs once before it returns
    stop()
    for (const [name, dates] of [
      ['ann', ['2026-11-08']],
      ['bea', ['2026-11-09']],
      ['cid', []],
      ['dan', ['2026-11-06']],
    ] as const)
      expect(
        (await userEm(orm, ids[name]).find(DayStatus, { complete: 1 })).map((row) => row.date),
        name,
      ).toEqual(dates)
  })

  test('a failed food import: to every admin who is not disabled, each in their language through their own reminders', async () => {
    const { orm, sent, fetch, env } = await people()
    const fake = fakeImports()
    const dir = mkdtempSync(join(tmpdir(), 'jobs-import-'))
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
    const runner = createFoodImportRunner({
      out: join(dir, 'foods.db'),
      launch: fake.launch,
      log: () => {},
      notify: (message) => notifyAdmins(orm, message, { fetch, env }),
    })
    runner.start('schedule', foodCountry('DE'))
    fake.last().fail('HTTP 503')
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    const notice = (locale: Locale) => inLocale(locale, () => ({ title: t().foodImport.failedTitle, text: t().foodImport.failedText('HTTP 503') }))
    expect(byUrl(sent)).toEqual([
      { url: 'http://ntfy.local/ann', ...notice('de-DE') },
      { url: 'http://ntfy.local/dan', ...notice('en-US') },
    ])
  })
})
