import request from 'supertest'
import { ntfyServers } from './ntfy.ts'
import { notify, reminderChecker, startReminders } from './reminders.ts'
import { ReminderSent } from './entities.ts'
import { appWithoutLogin, firstUserEm, testApp, testDatabase } from '../testing/test-databases.ts'

// Tests run with TZ=Europe/Berlin (vite.config.ts): 2026-11-10T09:00:00Z is 10:00 local.
const at = (localTime: string, date = '2026-11-10') => new Date(`${date}T${localTime}:00+01:00`)

afterEach(() => vi.unstubAllEnvs()) // (NTFY_SERVERS: the routes read process.env)

async function setup(env: Record<string, string> = { NTFY_URL: 'http://ntfy.local' }) {
  const { app, orm } = await testApp()
  const sent: { url: string; init: RequestInit }[] = []
  const fakeFetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return new Response('{}', { status: 200 })
  }) as unknown as typeof fetch
  const logs: string[] = []
  const check = reminderChecker(orm, { fetch: fakeFetch, env, log: (message) => logs.push(message) })
  return { orm, app, sent, logs, check }
}

describe('settings', () => {
  test('off by default, topic training, 10:00 and 20:00; the env URL is the default server', async () => {
    const { app } = await setup()
    await request(app)
      .get('/api/reminders')
      .expect(200, { enabled: false, serverUrl: null, topic: 'training', weighInBy: '10:00', loggedBy: '20:00', defaultServerUrl: null })
  })

  test('saves changes and refuses bad values', async () => {
    vi.stubEnv('NTFY_SERVERS', 'http://ntfy:80')
    const { app } = await setup()
    const saved = await request(app).put('/api/reminders').send({ enabled: true, serverUrl: 'http://ntfy:80/', weighInBy: '09:30', loggedBy: '' }).expect(200)
    expect(saved.body).toMatchObject({ enabled: true, serverUrl: 'http://ntfy:80/', topic: 'training', weighInBy: '09:30', loggedBy: null })
    await request(app).put('/api/reminders').send({ topic: 'a b' }).expect(400)
    await request(app).put('/api/reminders').send({ weighInBy: '9:30' }).expect(400)
    await request(app).put('/api/reminders').send({ serverUrl: 'ntfy' }).expect(400)
    await request(app).put('/api/reminders').send({ enabled: 'yes' }).expect(400)
  })
})

test("a server the admin took off the list: reminders can be switched off, not on, and it can't be picked again", async () => {
  vi.stubEnv('NTFY_SERVERS', 'http://ntfy.home')
  const { app } = await setup()
  const put = (settings: object) => request(app).put('/api/reminders').send(settings)
  await put({ enabled: true, serverUrl: 'http://ntfy.home' }).expect(200)
  vi.stubEnv('NTFY_SERVERS', '')
  const refused = { error: 'This server may not send to that ntfy server: ask the admin to add it to NTFY_SERVERS.' }

  // The app sends every setting, also the unchanged server.
  expect((await put({ enabled: false, serverUrl: 'http://ntfy.home', topic: 'training' }).expect(200)).body.enabled).toBe(false)
  await put({ enabled: true, serverUrl: 'http://ntfy.home' }).expect(400, refused)
  await put({ enabled: false, serverUrl: 'http://other.home' }).expect(400, refused)
})

describe('the minute check', () => {
  test('sends nothing while switched off', async () => {
    const { check, sent } = await setup()
    await check(at('21:00'))
    expect(sent).toEqual([])
  })

  test('no weigh-in by 10:00: one message that day, none before 10:00', async () => {
    const { app, check, sent } = await setup()
    await request(app).put('/api/reminders').send({ enabled: true })
    await check(at('09:59'))
    expect(sent).toEqual([])
    await check(at('10:00'))
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('http://ntfy.local/training')
    expect(sent[0].init).toMatchObject({ method: 'POST', body: 'No weigh-in today yet.', headers: { Title: 'Weigh-in' } })
    await check(at('10:01'))
    await check(at('13:00'))
    expect(sent).toHaveLength(1)
    // the next day again
    await check(at('10:00', '2026-11-11'))
    expect(sent).toHaveLength(2)
  })

  test('a weigh-in or a logged food stops the reminder', async () => {
    const { app, check, sent } = await setup()
    await request(app).put('/api/reminders').send({ enabled: true })
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
    await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'breakfast', quick: { name: 'Müsli', nutrients: { kcal: 300 } } })
    await check(at('21:00'))
    expect(sent).toEqual([])
  })

  test('nothing logged by 20:00, unless the day is marked complete', async () => {
    vi.stubEnv('NTFY_SERVERS', 'http://other:8080')
    const { app, check, sent } = await setup({ NTFY_URL: 'http://ntfy.local', NTFY_SERVERS: 'http://other:8080' })
    await request(app).put('/api/reminders').send({ enabled: true, weighInBy: null, serverUrl: 'http://other:8080', topic: 'food' })
    await check(at('19:59'))
    expect(sent).toEqual([])
    await check(at('20:00'))
    expect(sent.map((s) => [s.url, s.init.body])).toEqual([['http://other:8080/food', 'Nothing logged today yet.']])

    await request(app).put('/api/days/2026-11-11/status').send({ complete: true })
    await check(at('20:30', '2026-11-11'))
    expect(sent).toHaveLength(1)
  })

  test("NTFY_TOKEN goes only to NTFY_URL's server, never to a server a person typed in", async () => {
    vi.stubEnv('NTFY_SERVERS', 'https://attacker.example') // (listed, else it is refused: below)
    const { app, check, sent } = await setup({ NTFY_URL: 'https://ntfy.example', NTFY_TOKEN: 'operator-secret', NTFY_SERVERS: 'https://attacker.example' })
    const authorization = (i: number) => (sent[i].init.headers as Record<string, string>).Authorization
    await request(app).put('/api/reminders').send({ enabled: true, loggedBy: null })
    await check(at('10:00'))
    expect(sent[0].url).toBe('https://ntfy.example/training')
    expect(authorization(0)).toBe('Bearer operator-secret')

    await request(app).put('/api/reminders').send({ serverUrl: 'https://ntfy.example/' }) // the same server, written another way
    await check(at('10:00', '2026-11-11'))
    expect(authorization(1)).toBe('Bearer operator-secret')

    await request(app).put('/api/reminders').send({ serverUrl: 'https://attacker.example' })
    await check(at('10:00', '2026-11-12'))
    expect(sent[2].url).toBe('https://attacker.example/training')
    expect(authorization(2)).toBeUndefined()
  })

  test('the sent reminders are kept in the database', async () => {
    const { app, check, orm } = await setup()
    await request(app).put('/api/reminders').send({ enabled: true })
    await check(at('20:00'))
    const rows = await (await firstUserEm(orm)).find(ReminderSent, {}, { orderBy: { kind: 'asc' } })
    expect(rows.map(({ date, kind }) => ({ date, kind }))).toEqual([
      { date: '2026-11-10', kind: 'logged' },
      { date: '2026-11-10', kind: 'weighIn' },
    ])
  })

  test('without a server URL nothing is sent', async () => {
    const { app, check, sent } = await setup({})
    await request(app).put('/api/reminders').send({ enabled: true })
    await check(at('21:00'))
    expect(sent).toEqual([])
  })

  test('ntfy unreachable: logged once, no crash, sent on a later minute', async () => {
    const { app, orm } = await testApp()
    await request(app).put('/api/reminders').send({ enabled: true, loggedBy: null })
    let reachable = false
    const calls: string[] = []
    const fakeFetch = (async (url: string) => {
      calls.push(url)
      if (!reachable) throw new TypeError('fetch failed')
      return new Response('{}')
    }) as unknown as typeof fetch
    const logs: string[] = []
    const check = reminderChecker(orm, { fetch: fakeFetch, env: { NTFY_URL: 'http://ntfy.local' }, log: (m) => logs.push(m) })
    await check(at('10:00'))
    await check(at('10:01'))
    expect(calls).toHaveLength(2)
    expect(logs).toEqual(['reminders: could not send the weighIn reminder to http://ntfy.local: fetch failed'])
    reachable = true
    await check(at('10:02'))
    await check(at('10:03'))
    expect(calls).toHaveLength(3)
  })

  test('the timer runs the check every minute', async () => {
    vi.useFakeTimers({ now: at('10:00') })
    try {
      const { orm } = await testDatabase()
      await request(appWithoutLogin(orm)).put('/api/reminders').send({ enabled: true })
      const urls: string[] = []
      const fakeFetch = (async (url: string) => (urls.push(url), new Response('{}'))) as unknown as typeof fetch
      const stop = startReminders(orm, { fetch: fakeFetch, env: { NTFY_URL: 'http://ntfy.local' } })
      expect(urls).toEqual([])
      await vi.advanceTimersByTimeAsync(60_000)
      // The check's queries take real time on a database server: wait for the send (in 10 ms steps of the fake clock).
      await vi.waitFor(() => expect(urls).toEqual(['http://ntfy.local/training']), { interval: 10, timeout: 10_000 })
      stop()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("the ntfy servers people may choose: NTFY_URL's and NTFY_SERVERS'", () => {
  const env = { NTFY_URL: 'https://ntfy.example', NTFY_SERVERS: 'http://192.168.1.5:8080, https://ntfy.sh' }
  const notAllowed = 'This server may not send to that ntfy server: ask the admin to add it to NTFY_SERVERS.'

  test("the list: origins, comma- or space-separated, NTFY_URL's too; a typo stops the start", () => {
    expect(ntfyServers({ NTFY_URL: 'https://ntfy.example/base', NTFY_SERVERS: ' http://192.168.1.5:8080/, https://ntfy.sh  http://NTFY.lan ' })).toEqual([
      'http://192.168.1.5:8080',
      'https://ntfy.sh',
      'http://ntfy.lan',
      'https://ntfy.example',
    ])
    expect(ntfyServers({})).toEqual([])
    for (const typo of ['ntfy.lan', 'ftp://ntfy.lan', 'http://']) expect(() => ntfyServers({ NTFY_SERVERS: typo }), typo).toThrow(`not "${typo}"`)
    expect(() => ntfyServers({ NTFY_URL: 'ntfy.example' })).toThrow('not "ntfy.example"')
  })

  test("a listed server (the household's own too) is taken; another is refused when saved, and nothing goes to it", async () => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
    const { app, check, sent } = await setup(env)
    const save = (serverUrl: string | null) => request(app).put('/api/reminders').send({ enabled: true, loggedBy: null, serverUrl })
    await save('https://ntfy.example/').expect(200) // NTFY_URL's, always
    await save('https://ntfy.sh').expect(200)
    for (const elsewhere of ['http://192.168.1.1/admin', 'https://attacker.example', 'http://192.168.1.5:8081'])
      expect((await save(elsewhere).expect(400)).body.error, elsewhere).toBe(notAllowed)
    expect((await request(app).get('/api/reminders')).body.serverUrl).toBe('https://ntfy.sh') // unchanged by the refusals
    await save('http://192.168.1.5:8080/').expect(200)
    await check(at('10:00'))
    expect(sent.map((s) => s.url)).toEqual(['http://192.168.1.5:8080/training'])
  })

  test('a server saved while listed and listed no more gets nothing: neither the reminders nor the test message', async () => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
    const { app, orm } = await testApp()
    await request(app).put('/api/reminders').send({ enabled: true, loggedBy: null, serverUrl: 'https://ntfy.sh' }).expect(200)
    const sent: string[] = []
    const fakeFetch = (async (url: string) => (sent.push(url), new Response('{}'))) as unknown as typeof fetch
    vi.stubEnv('NTFY_SERVERS', '')
    await reminderChecker(orm, { fetch: fakeFetch, env: { NTFY_URL: env.NTFY_URL } })(at('10:00'))
    const later = appWithoutLogin(orm, { fetch: fakeFetch })
    expect((await request(later).post('/api/reminders/test').set('X-Pumpernickel', '1').expect(400)).body.error).toBe(notAllowed)
    expect(sent).toEqual([])
  })
})

test('POST /api/reminders/test sends a test message or says why not', async () => {
  vi.stubEnv('NTFY_SERVERS', 'http://ntfy.local')
  const { orm } = await testDatabase()
  const fakeFetch = vi.fn(async () => new Response('{}')) as unknown as typeof fetch
  const app = appWithoutLogin(orm, { fetch: fakeFetch })
  await request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').expect(400, { error: 'Enter the ntfy server first.' })
  await request(app).put('/api/reminders').send({ serverUrl: 'http://ntfy.local' })
  await request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').expect(200, { ok: true })
  expect(fakeFetch).toHaveBeenCalledWith('http://ntfy.local/training', expect.objectContaining({ method: 'POST' }))

  const down = appWithoutLogin(orm, { fetch: (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch })
  const answer = await request(down).post('/api/reminders/test').set('X-Pumpernickel', '1').expect(502)
  expect(answer.body.error).toBe('Could not reach ntfy at http://ntfy.local.') // (not what it answered: the log has that)
})

describe('supplement reminders', () => {
  /** Reminders on (no weigh-in or diary ones), Omega-3, D3 and calcium at lunch, zinc on waking, magnesium as needed before bed. */
  async function supplements() {
    const { app, check, sent } = await setup()
    await request(app).put('/api/reminders').send({ enabled: true, weighInBy: null, loggedBy: null })
    const post = (body: object) => request(app).post('/api/supplements').send(body).expect(201)
    await post({ name: 'Zinc', dose: 10, unit: 'mg', slot: 'waking' })
    await post({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1, slot: 'lunch' })
    await post({ name: 'Vitamin D3', dose: 1000, unit: 'IU', slot: 'lunch' })
    await post({ name: 'Calcium', dose: 500, unit: 'mg', slot: 'lunch' })
    await post({ name: 'Magnesium', dose: 300, unit: 'mg', slot: 'bed', schedule: 'optional' })
    const remind = (slot: string, remindBy: string | null) => request(app).put(`/api/supplements/slots/${slot}`).send({ remindBy }).expect(200)
    return { app, check, sent, remind }
  }
  const messages = (sent: { init: RequestInit }[]) => sent.map((s) => [(s.init.headers as Record<string, string>).Title, s.init.body])

  test('per time of day at its Remind by: one message per time with its supplements due and not complete, once a day', async () => {
    const { app, check, sent, remind } = await supplements()
    for (const [slot, time] of [
      ['waking', '09:00'],
      ['lunch', '14:00'],
      ['bed', '22:00'],
    ])
      await remind(slot, time)
    await request(app).put('/api/supplements/1/intake/2026-11-10').send({}) // zinc taken
    await request(app).put('/api/supplements/2/intake/2026-11-10').send({ amount: 1 })
    await request(app).put('/api/supplements/4/intake/2026-11-10').send({})
    await check(at('13:59'))
    expect(sent).toEqual([]) // zinc complete at 09:00
    await check(at('14:00'))
    expect(messages(sent)).toEqual([['Lunch', 'Omega-3: 1 of 2 capsules so far · Vitamin D3: not taken yet']])
    await check(at('14:30'))
    await check(at('23:00')) // magnesium is as needed: never reminded
    expect(sent).toHaveLength(1)

    // The next day zinc isn't taken; lunch complete. A time without Remind by is never reminded.
    for (const id of [2, 3, 4]) await request(app).put(`/api/supplements/${id}/intake/2026-11-11`).send({})
    await remind('waking', null)
    await check(at('23:00', '2026-11-11'))
    expect(sent).toHaveLength(1)
  })

  test('a meal time 30 minutes after its meal is first logged that day, if before its Remind by', async () => {
    const { app, check, sent, remind } = await supplements()
    await remind('lunch', '15:00')
    const logLunch = async (now: Date, date = '2026-11-10') => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(now)
      try {
        await request(app)
          .post(`/api/days/${date}/diary`)
          .send({ meal: 'lunch', quick: { name: 'Stew', nutrients: { kcal: 600 } } })
          .expect(201)
      } finally {
        vi.useRealTimers()
      }
    }
    await logLunch(at('20:00', '2026-11-09'), '2026-11-10') // logged ahead the evening before: not lunch on the day
    await logLunch(at('12:10'))
    await logLunch(at('12:25')) // the first entry counts
    const day = (await request(app).get('/api/supplements/day/2026-11-10')).body
    expect(day.slots.find((slot: { key: string }) => slot.key === 'lunch')).toEqual({
      key: 'lunch',
      name: 'Lunch',
      remindBy: '15:00',
      loggedAt: '2026-11-10T11:10:00.000Z',
    })
    await check(at('12:39'))
    expect(sent).toEqual([])
    await check(at('12:40'))
    expect(messages(sent)).toEqual([['Lunch', 'Omega-3: not taken yet · Vitamin D3: not taken yet · Calcium: not taken yet']])
    await check(at('15:00'))
    expect(sent).toHaveLength(1)
  })
})

test('other messages (a failed food import) go to the same topic, only while the reminders are on', async () => {
  const { app, orm, sent } = await setup()
  const fake = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return new Response('{}', { status: 200 })
  }) as unknown as typeof fetch
  const env = { NTFY_URL: 'http://ntfy.local' }
  expect(await notify(await firstUserEm(orm), { title: 'Food import failed', text: 'HTTP 503' }, { fetch: fake, env })).toBe(false)
  await request(app).put('/api/reminders').send({ enabled: true, topic: 'pumpernickel' }).expect(200)
  expect(await notify(await firstUserEm(orm), { title: 'Food import failed', text: 'HTTP 503' }, { fetch: fake, env })).toBe(true)
  expect(sent).toHaveLength(1)
  expect(sent[0].url).toBe('http://ntfy.local/pumpernickel')
  expect(sent[0].init.body).toBe('HTTP 503')
  expect(sent[0].init.headers).toMatchObject({ Title: 'Food import failed', Tags: 'warning' })
})

test('a check that cannot read the database logs it and goes on', async () => {
  const { app, orm, check, logs, sent } = await setup()
  await request(app).put('/api/reminders').send({ enabled: true })
  const connection = orm.em.getConnection()
  await connection.execute('alter table reminder_settings rename to reminder_settings_away')
  try {
    await expect(check(at('10:00'))).resolves.toBeUndefined()
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatch(/^reminders: check failed for admin: .*reminder_settings/) // the person's, the others' go on
  } finally {
    await connection.execute('alter table reminder_settings_away rename to reminder_settings')
  }
  await check(at('10:01'))
  expect(sent).toHaveLength(1)
})
