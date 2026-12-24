// The server in German: messages by Accept-Language (setting 'auto') and by the stored language, the ntfy reminders
// in the stored language, default meal and quick add names, the food import's failure texts and the starter content.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createFoodImportRunner, type ImportChild } from './food-data/import-runner.ts'
import { t } from '../shared/i18n/index.ts'
import { reminderChecker } from './reminders/reminders.ts'
import { setSetting } from './settings/settings.ts'
import { localeWithoutRequest, storedLocale, withLocale } from './settings/request-locale.ts'
import { groupsOf, starterExercises } from '../shared/training/starter/exercises.ts'
import { starterGroups } from '../shared/training/starter/groups.ts'
import { localStarter } from '../shared/training/starter/localized.ts'
import { starterTemplates } from '../shared/training/starter/templates.ts'
import { setRange } from '../shared/training/rules.ts'
import { appWithoutLogin, firstUserEm, testApp, testDatabase } from './testing/test-databases.ts'

const german = { 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8' }

async function setup() {
  const { app } = await testApp()
  return { app }
}

describe('messages', () => {
  test('in German by Accept-Language, in English without it', async () => {
    const { app } = await setup()
    const add = (headers = {}) => request(app).post('/api/supplements').set(headers).send({ name: '', dose: 1, unit: 'g' }).expect(400)
    expect((await add(german)).body.error).toBe('Gib einen Namen ein.')
    expect((await add()).body.error).toBe('Enter a name.')

    const meal = await request(app)
      .post('/api/days/2026-12-16/diary')
      .set(german)
      .send({ meal: 'elevenses', quick: { nutrients: { kcal: 1 } } })
    expect(meal.body.error).toBe('Wähle eine Mahlzeit.')
    const kcal = await request(app)
      .post('/api/days/2026-12-16/diary')
      .set(german)
      .send({ meal: 'lunch', quick: { name: 'Kuchen' } })
    expect(kcal.body.error).toBe('Gib die kcal oder die Makros ein.')
    const copy = await request(app).post('/api/exercises/99/copy').set(german).send({ name: 'Kopie' }).expect(404)
    expect(copy.body.error).toBe('Diese Übung gibt es nicht.')
  })

  test('in the stored language whatever the request says; numbers with a decimal comma', async () => {
    const { app } = await setup()
    await request(app).put('/api/settings').send({ language: 'de-DE' }).expect(200)
    const profile = { validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
    const pal = await request(app)
      .put('/api/profile')
      .set('Accept-Language', 'en-GB')
      .send({ ...profile, pal: 3 })
      .expect(400)
    expect(pal.body.error).toBe('Der Aktivitätsfaktor (PAL) muss zwischen 1 und 2,5 liegen.')
    const deficit = await request(app)
      .put('/api/profile')
      .send({ ...profile, fixedKcal: 2000 })
      .expect(400)
    expect(deficit.body.error).toBe('Das Defizit oder der Überschuss muss zwischen 0 und 1.500 kcal am Tag liegen.')
    const waist = await request(app).put('/api/waist/2026-12-16').send({ cm: 5 }).expect(400)
    expect(waist.body.error).toBe('Gib den Taillenumfang in cm ein (30–250).')
    await request(app).post('/api/groups').send({ name: 'Brust' }).expect(201)
    const taken = await request(app).post('/api/groups').send({ name: 'Brust' }).expect(400)
    expect(taken.body.error).toBe('Dieser Name ist schon vergeben.')
  })

  test('messages about the request itself stay English', async () => {
    const { app } = await setup()
    const { body } = await request(app).put('/api/setup').set(german).send({ done: false }).expect(400)
    expect(body.error).toBe('done can only be true.')
  })
})

describe('reminders (ntfy) in the stored language', () => {
  async function withNtfy() {
    const { orm } = await testDatabase()
    const sent: { url: string; init: RequestInit }[] = []
    const fakeFetch = (async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      return new Response('{}', { status: 200 })
    }) as unknown as typeof fetch
    const app = appWithoutLogin(orm, { fetch: fakeFetch })
    const check = reminderChecker(orm, { fetch: fakeFetch, env: { NTFY_URL: 'http://ntfy.local' }, log: () => {} })
    return { app, sent, check }
  }
  // Tests run with TZ=Europe/Berlin (vite.config.ts).
  const at = (localTime: string) => new Date(`2026-11-10T${localTime}:00+01:00`)

  test('weigh-in and food diary, the title encoded when it is not ASCII', async () => {
    const { app, sent, check } = await withNtfy()
    await request(app).put('/api/settings').send({ language: 'de-DE' })
    await request(app).put('/api/reminders').send({ enabled: true })
    await check(at('21:00'))
    expect(sent.map((s) => s.init.body)).toEqual(['Heute noch nicht gewogen.', 'Heute noch nichts eingetragen.'])
    expect(sent[0].init.headers).toMatchObject({ Title: 'Wiegen' })
    const title = (sent[1].init.headers as Record<string, string>).Title
    expect(title).toMatch(/^=\?UTF-8\?B\?.+\?=$/)
    expect(Buffer.from(title.slice(10, -2), 'base64').toString()).toBe('Ernährungstagebuch')
  })

  test('supplements: German units and numbers', async () => {
    const { app, sent, check } = await withNtfy()
    await request(app).put('/api/settings').send({ language: 'de-DE' })
    await request(app).put('/api/reminders').send({ enabled: true, weighInBy: null, loggedBy: null })
    await request(app).post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1, slot: 'bed' }).expect(201)
    await request(app).post('/api/supplements').send({ name: 'Kreatin', dose: 3.5, unit: 'g', step: 1.5, slot: 'bed' }).expect(201)
    await request(app).put('/api/supplements/slots/bed').send({ remindBy: '20:00' }).expect(200)
    await request(app).put('/api/supplements/1/intake/2026-11-10').send({ amount: 1 })
    await check(at('20:00'))
    expect(sent.map((s) => [(s.init.headers as Record<string, string>).Title, s.init.body])).toEqual([
      ['Vor dem Schlafen', 'Omega-3: erst 1 von 2 Kapseln · Kreatin: noch nicht genommen'],
    ])
  })

  test('English while the language is auto (there is no request to ask)', async () => {
    const { app, sent, check } = await withNtfy()
    await request(app).put('/api/reminders').set(german).send({ enabled: true, loggedBy: null })
    await check(at('21:00'))
    expect(sent.map((s) => s.init.body)).toEqual(['No weigh-in today yet.'])
  })

  test('the test message too; its errors in the language of the request', async () => {
    vi.stubEnv('NTFY_SERVERS', 'http://ntfy:80')
    onTestFinished(() => void vi.unstubAllEnvs())
    const { app, sent } = await withNtfy()
    expect((await request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').set(german).expect(400)).body.error).toBe(
      'Gib zuerst den ntfy-Server ein.',
    )
    await request(app).put('/api/settings').send({ language: 'de-DE' })
    await request(app).put('/api/reminders').send({ serverUrl: 'http://ntfy:80' }).expect(200)
    await request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').set('Accept-Language', 'en-GB').expect(200)
    expect(sent.map((s) => s.init.body)).toEqual(['Testnachricht: Erinnerungen kommen auf diesem Handy an.'])
  })
})

describe('the food import', () => {
  test('a failure is written in the stored language, also for ntfy', () => {
    let exit: (code: number | null, signal: string | null) => void = () => {}
    const child: ImportChild = {
      on(event, listener) {
        if (event === 'exit') exit = listener
      },
      kill: () => true,
    }
    const notified: { title: string; text: string }[] = []
    const dir = mkdtempSync(join(tmpdir(), 'i18n-de-import-'))
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
    const runner = createFoodImportRunner({
      out: join(dir, 'foods.db'),
      launch: () => child,
      database: () => null,
      log: () => {},
      notify: (message) => notified.push(withLocale('de-DE', message)), // an admin whose language is German
      locale: () => 'de-DE',
    })
    runner.start('schedule', { code: 'DE', name: 'Germany', tag: 'en:germany', languages: ['de'], generic: 'bls' })
    exit(1, null)
    expect(runner.status()).toMatchObject({ state: 'failed', error: 'Der Import endete mit dem Exit-Code 1.' })
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(notified).toEqual([
          { title: 'Lebensmittel-Import fehlgeschlagen', text: 'Der Import endete mit dem Exit-Code 1. Er wird morgen Nacht noch einmal versucht.' },
        ])
        resolve()
      }),
    )
  })
})

test('as main.ts wires it: the language read at start, then each one stored in the app', async () => {
  const exits: ((code: number | null, signal: string | null) => void)[] = []
  const child: ImportChild = {
    on(event, listener) {
      if (event === 'exit') exits.push(listener)
    },
    kill: () => true,
  }
  const dir = mkdtempSync(join(tmpdir(), 'i18n-de-import-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const { orm } = await testDatabase()
  await setSetting(await firstUserEm(orm), 'language', 'de-DE')
  let locale = await storedLocale(await firstUserEm(orm))
  const runner = createFoodImportRunner({ out: join(dir, 'foods.db'), launch: () => child, database: () => null, log: () => {}, locale: () => locale })
  const app = appWithoutLogin(orm, {}, { languageChanged: (setting) => (locale = localeWithoutRequest(setting)) })
  const fail = () => {
    runner.start('manual', { code: 'DE', name: 'Germany', tag: 'en:germany', languages: ['de'], generic: 'bls' })
    exits.at(-1)!(1, null)
    return runner.status().error
  }
  expect(fail()).toBe('Der Import endete mit dem Exit-Code 1.')
  await request(app).put('/api/settings').send({ language: 'en-US' }).expect(200)
  expect(fail()).toBe('The import ended with exit code 1.')
  await request(app).put('/api/settings').send({ units: 'imperial' }).expect(200) // not the language
  await request(app).put('/api/settings').send({ language: 'xx' }).expect(400)
  expect(fail()).toBe('The import ended with exit code 1.')
  await request(app).put('/api/settings').send({ language: 'auto' }).expect(200)
  expect(locale).toBe('en-GB')
})

describe('default names', () => {
  test('the meals in the language of the request; a changed name stays as typed', async () => {
    const { app } = await setup()
    const names = async (headers = {}) => (await request(app).get('/api/meals').set(headers)).body.map((m: { name: string }) => m.name)
    expect(await names(german)).toEqual(['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'])
    expect(await names()).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks'])

    // The German default typed in German is no change; another name is kept in every language.
    await request(app)
      .put('/api/meals')
      .set(german)
      .send([
        { key: 'breakfast', name: 'Frühstück' },
        { key: 'snacks', name: 'Naschen' },
      ])
    expect(await names()).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Naschen'])
    expect(await names(german)).toEqual(['Frühstück', 'Mittagessen', 'Abendessen', 'Naschen'])
  })

  test('a quick add without a name is a Schnelleintrag, kept as such', async () => {
    const { app } = await setup()
    const { body } = await request(app)
      .post('/api/days/2026-12-16/diary')
      .set(german)
      .send({ meal: 'snacks', quick: { nutrients: { kcal: 200 } } })
      .expect(201)
    expect(body.name).toBe('Schnelleintrag')
    const day = (await request(app).get('/api/days/2026-12-16/diary')).body
    expect(day.meals[3].entries[0].name).toBe('Schnelleintrag')
  })
})

describe('starter content', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T12:00:00') }) // Wednesday 16 December
  })
  afterEach(() => vi.useRealTimers())

  test('the German content has the shape of the English, with unique names', () => {
    const de = withLocale('de-DE', localStarter)
    expect(de.groups).toHaveLength(starterGroups.length)
    expect(new Set(de.groups).size).toBe(de.groups.length)
    const names = de.exercises.map((e) => e.name)
    expect(new Set(names).size).toBe(names.length)
    for (const exercise of de.exercises) for (const group of groupsOf(exercise)) expect(de.groups).toContain(group)
    for (const template of de.templates)
      for (const entry of template.days.flatMap((day) => day.entries)) {
        expect(names).toContain(entry.exercise)
        expect(setRange(entry.sets).min).toBeGreaterThan(0)
      }
    expect(de.templates.map((template) => template.id)).toEqual(starterTemplates.map((template) => template.id))
    expect(withLocale('en-GB', localStarter).exercises).toEqual(starterExercises)
    expect(withLocale('en-US', localStarter).templates).toEqual(starterTemplates)
  })

  test('German: a template adds German groups, exercises and plan entries', async () => {
    const { app } = await setup()
    const { body } = await request(app).post('/api/setup/starter').set(german).send({ template: 'climber' }).expect(200)
    expect(body.groups).toBe(12)
    const groups = (await request(app).get('/api/groups')).body.map((g: { name: string }) => g.name)
    expect(groups).toEqual([
      'Brust',
      'Schultern',
      'Trizeps',
      'Rücken & Latissimus',
      'Bizeps',
      'Quadrizeps',
      'Gesäß',
      'Beinbeuger',
      'Waden',
      'Rumpf',
      'Finger & Unterarme',
      'Rotatorenmanschette',
    ])
    const exercises = (await request(app).get('/api/exercises')).body
    const pushUp = exercises.find((e: { name: string }) => e.name === 'Liegestütz')
    expect(pushUp).toMatchObject({ easier: 'Knieliegestütze', track: 'amount' })

    const plan = (await request(app).get('/api/plan')).body
    const name = (id: number) => exercises.find((e: { id: number }) => e.id === id).name
    const wednesday = plan.filter((e: { weekday: number }) => e.weekday === 3)
    expect(wednesday[0]).toMatchObject({ sets: '5', reps: '10 s, 3 min Pause', optional: true })
    expect(name(wednesday[0].exerciseId)).toBe('Max Hangs')
    const saturday = plan.filter((e: { weekday: number }) => e.weekday === 6)
    expect(saturday.map((e: { exerciseId: number; notes: string }) => `${name(e.exerciseId)}: ${e.notes}`)).toContain('Seitstütz: Pro Seite')

    const again = await request(app).post('/api/setup/starter').set(german).send({ template: 'climber' }).expect(409)
    expect(again.body.error).toBe('Der heutige Plan hat schon Einträge. Ein Startplan kommt nur in einen leeren Plan.')
  })

  test('Add from library takes the names in the language of the request', async () => {
    const { app } = await setup()
    await request(app)
      .post('/api/setup/starter')
      .set(german)
      .send({ exercises: ['Kniebeuge', 'Klimmzug'] })
      .expect(200, { groups: 4, exercises: 2, entries: 0 })
    await request(app)
      .post('/api/setup/starter')
      .set(german)
      .send({ exercises: ['Back squat'] })
      .expect(400)
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['Kniebeuge'] })
      .expect(400)
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['Dip'] })
      .expect(200, { groups: 3, exercises: 1, entries: 0 })
    const names = (await request(app).get('/api/exercises')).body.map((e: { name: string }) => e.name)
    expect(names.toSorted()).toEqual(['Dip', 'Klimmzug', 'Kniebeuge'])
  })

  test('added in German by its id, a library exercise is there in English too', async () => {
    const { app } = await setup()
    await request(app)
      .post('/api/setup/starter')
      .set(german)
      .send({ exercises: ['back-squat'] })
      .expect(200, { groups: 2, exercises: 1, entries: 0 })
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['back-squat', 'pull-up'] })
      .expect(200, { groups: 4, exercises: 1, entries: 0 }) // (the groups are the names of the language)
    const exercises = (await request(app).get('/api/exercises')).body
    expect(exercises.map((e: { name: string; libraryId: string }) => [e.name, e.libraryId])).toEqual([
      ['Kniebeuge', 'back-squat'],
      ['Pull-up', 'pull-up'],
    ])
  })

  test('English when English', async () => {
    const { app } = await setup()
    await request(app).post('/api/setup/starter').set('Accept-Language', 'en-US').send({ template: 'full-body' }).expect(200)
    const groups = (await request(app).get('/api/groups')).body.map((g: { name: string }) => g.name)
    expect(groups[0]).toBe('Chest')
    const exercises = (await request(app).get('/api/exercises')).body.map((e: { name: string }) => e.name)
    expect(exercises).toContain('Back squat')
  })
})

test('t() outside a request is English, inside withLocale the locale’s', () => {
  expect(t().diary.quickAdd).toBe('Quick add')
  expect(withLocale('de-DE', () => t().diary.quickAdd)).toBe('Schnelleintrag')
  expect(withLocale('de-DE', () => t().reminders.unit('drop', 3))).toBe('Tropfen')
  expect(t().reminders.unit('drop', 3)).toBe('drops')
})
