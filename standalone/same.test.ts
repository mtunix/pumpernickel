// The app without a server answers as the server does: the same requests to both, one after the other, each answer the
// same (status, body, the headers the client reads). The server (AUTH=none, testing/the-server.ts) is the measure. On
// this side everything is as in the browser but the browser's file: SQLite as WebAssembly, the router (router.ts), the
// stand-in for AsyncLocalStorage (turns.ts). The reference foods are the importers' samples: imported there, filled in from food packs here. Every route of the
// features has to be among the requests.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { foodCountry } from '../server/food-data/countries.ts'
import { importFoods } from '../server/food-data/import.ts'
import type { ApiAnswer } from './router.ts'
import type { StandaloneApp } from './app.ts'
import { now } from './testing/clock.ts'
import { fakeOff } from './testing/fake-off.ts'
import { FoodPacks } from './foods/packs.ts'
import { samplePacks, samples, testTools } from './testing/food-packs.ts'
import { openStandalone } from './testing/open.ts'

type Row = Record<string, string>
type Server = { port: number; tables: Row[]; migrations: Row[] }
type Options = { status?: number; headers?: Record<string, string>; text?: string }

let server: Server
let thread: Worker
let dir: string
let app: StandaloneApp
let query: (sql: string) => Promise<Row[]>
const answered = new Set<string>()

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now })
  dir = mkdtempSync(join(tmpdir(), 'same-'))
  const foods = join(dir, 'foods.db')
  await importFoods({ out: foods, bls: join(samples, 'bls-sample.zip'), off: join(samples, 'off-sample.csv.gz'), minRows: { bls: 1, off: 1 }, log: () => {} })
  thread = new Worker(new URL('./testing/the-server.ts', import.meta.url), { workerData: { foods } })
  server = await new Promise<Server>((resolve, reject) => thread.once('message', resolve).once('error', reject))
  const opened = await openStandalone({ fetch: fakeOff, foods: await germanFoods() })
  query = (sql) => opened.orm.em.getConnection().execute<Row[]>(sql)
  app = opened.app
})
afterAll(async () => {
  vi.useRealTimers()
  await thread.terminate()
  rmSync(dir, { recursive: true, force: true })
})

/** Germany's foods as the app without a server gets them: its generic ones, then its products too. */
async function germanFoods() {
  const { out, manifest, remove } = await samplePacks()
  const { tools } = await testTools(out, manifest)
  const packs = new FoodPacks(tools)
  const germany = foodCountry('DE')
  await packs.follow(germany)
  packs.addProducts(germany)
  await vi.waitFor(() => expect(packs.status(germany).products).not.toBeNull(), { timeout: 10_000 })
  remove()
  return packs
}

/** What differs from one database to the next: the person's id, the times things were made. */
const plain = (text: string) =>
  text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'a UUID')
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, 'a time')
    .replace(/("version":")[^"]+/, '$1a version')

const headersRead = ['content-type', 'content-disposition', 'retry-after', 'idempotent-replay']

/** Sends the request to both and compares the answers; the server's, read, once it is 2xx or status. */
async function send(
  method: string,
  url: string,
  body?: unknown,
  { status, headers = {}, text = body === undefined ? undefined : JSON.stringify(body) }: Options = {},
) {
  const sent = { 'content-type': 'application/json', 'accept-language': 'en-GB', ...headers }
  const response = await fetch(`http://127.0.0.1:${server.port}${url}`, { method, headers: sent, body: text })
  const served = {
    status: response.status,
    headers: Object.fromEntries(headersRead.flatMap((name) => (response.headers.has(name) ? [[name, response.headers.get(name)]] : []))),
    body: plain(await response.clone().text()),
  }
  const { status: status2, headers: headers2, body: body2 }: ApiAnswer = await app.answer({ method, url, headers: sent, body: text })
  const name = `${method} ${url} ${text?.slice(0, 200) ?? ''}`
  expect(
    {
      name,
      status: status2,
      headers: Object.fromEntries(headersRead.flatMap((name) => (name in headers2 ? [[name, headers2[name]]] : []))),
      body: plain(body2 ?? ''),
    },
    name,
  ).toEqual({ name, ...served })
  if (status === undefined ? !response.ok : response.status !== status) throw new Error(`${name} was answered ${response.status}: ${served.body}`)
  if (response.ok || status === 404) {
    const path = url.split('?')[0]
    const route = app.routes.find((route) => route.method === method && route.pattern.test(path))
    if (route && (response.ok || route.path === '/api/foods/ref/:id')) answered.add(`${route.method} ${route.path}`)
  }
  return response.headers.get('content-type')?.includes('json') ? await response.json() : undefined
}
const get = (url: string, options?: Options) => send('GET', url, undefined, options)
const post = (url: string, body?: unknown, options?: Options) => send('POST', url, body, options)
const put = (url: string, body?: unknown, options?: Options) => send('PUT', url, body, options)
const remove = (url: string, options?: Options) => send('DELETE', url, undefined, options)

const monday = '2026-12-07'
const day = (offset: number) => new Date(Date.UTC(2026, 9, 29 + offset)).toISOString().slice(0, 10) // from 2026-10-29

test('the database is the same: its tables, and the migrations run', async () => {
  expect(await query('select type, name, sql from sqlite_master order by name')).toEqual(server.tables)
  expect(await query('select name from mikro_orm_migrations order by id')).toEqual(server.migrations)
})

test('every route of the features answers as on the server', { timeout: 120_000 }, async () => {
  // The start: a new database, the settings, the setup
  await get('/api/health')
  const me = await get('/api/me')
  expect(me).toMatchObject({ username: 'admin', role: 'admin', first: true, auth: 'none', methods: [], hasPassword: false, hasPin: false })
  await get('/api/setup')
  await get('/api/settings')
  await put('/api/settings', { units: 'metric', language: 'de-DE', theme: 'rye-field', equipment: ['pull-up-bar', 'bands'] })
  await put('/api/settings', { units: 'stones' }, { status: 400 }) // (refused in German)
  await put('/api/settings', { units: 'metric', language: 'auto', theme: 'pumpernickel', equipment: ['pull-up-bar', 'bands'] })
  await put('/api/setup', { uses: { training: true, nutrition: true }, done: true })
  await post('/api/setup/starter', { groups: true })

  // Training
  const { id: back } = await post('/api/groups', { name: 'Upper back' })
  const { id: legs } = await post('/api/groups', { name: 'Hind legs' })
  const { id: spare } = await post('/api/groups', { name: 'Spare' })
  await post('/api/groups', { name: 'Spare' }, { status: 400 }) // a name there is: the database's constraint
  await put(`/api/groups/${spare}`, { name: 'Spare parts' })
  await remove(`/api/groups/${spare}`)
  const { id: pull } = await post('/api/exercises', { name: 'Pull-up', groupIds: [back] })
  const { id: squat } = await post('/api/exercises', { name: 'Squat', groupIds: [legs, back] })
  await post('/api/exercises', { name: 'Dips', groupIds: [999] }, { status: 400 }) // no such group: a foreign key
  await put(`/api/exercises/${pull}`, {
    name: 'Pull-up',
    groupIds: [back],
    measure: 'reps',
    track: 'weighted',
    archived: false,
    easier: 'negatives',
    setting: { name: 'band', unit: 'kg', harder: 'less' },
    equipment: ['rings'],
  })
  const { id: copy } = await post(`/api/exercises/${squat}/copy`, { name: 'Front squat' })
  const { id: gone } = await post('/api/exercises', { name: 'Gone', groupIds: [legs] })
  await put(`/api/exercises/${gone}/library`, { libraryId: null })
  await remove(`/api/exercises/${gone}`)
  await get('/api/training-activities')
  await put(`/api/training-activities/${pull}`, { activityCode: '02022', minutesPerSet: 3.5 })
  const [plan] = await get('/api/plans')
  const { id: entry } = await post('/api/plan', { weekday: 1, exerciseId: pull, sets: '3', reps: '5', notes: 'langsam „ganz“ 💪', optional: false })
  const { id: other } = await post('/api/plan', { weekday: 1, exerciseId: squat, sets: '4', reps: '8', notes: '', optional: true })
  const { id: third } = await post('/api/plan', { weekday: 3, exerciseId: copy, sets: '2', reps: '10', notes: '', optional: false })
  await put(`/api/plan/${third}`, { weekday: 3, exerciseId: copy, sets: '3', reps: '8–12', notes: 'deep', optional: true })
  await put(`/api/plans/${plan.id}/days/1/order`, { entryIds: [other, entry] })
  await remove(`/api/plan/${third}`)
  const { id: plan2 } = await post('/api/plans', { startsOn: '2026-12-14', note: 'next block' })
  await put(`/api/plans/${plan2}`, { startsOn: '2026-12-15', note: 'a day later' })
  const { id: holiday } = await post('/api/holidays', { startsOn: '2026-12-21', endsOn: '2027-01-03', note: 'trip', equipment: ['hangboard'] })
  await put(`/api/holidays/${holiday}`, { startsOn: '2026-12-22', endsOn: '2027-01-03', note: 'trip', equipment: ['rings'] })
  await post('/api/plan', { weekday: 3, exerciseId: copy, sets: '3', reps: '12', notes: '', optional: false, planId: holiday })
  await put(`/api/holidays/${holiday}/apart/${copy}`)
  await get(`/api/plan?plan=${holiday}`)
  await remove(`/api/holidays/${holiday}/apart/${copy}`)
  for (const [date, kg] of [
    ['2026-11-30', 10],
    [monday, 12.5],
  ] as const) {
    // prettier-ignore
    await put(`/api/days/${date}/exercises/${pull}`, { setsDone: 2 })
    await put(`/api/days/${date}/exercises/${pull}/sets/1`, { reps: 5, weightKg: kg })
    await put(`/api/days/${date}/exercises/${pull}/sets/2`, { reps: 4, weightKg: kg, easierReps: 2 })
  }
  await put(`/api/days/${monday}/exercises/${pull}/sets/2`, { reps: 7.5 }, { status: 400 })
  await put('/api/days/2026-02-30/note', { note: 'no such day' }, { status: 400 })
  await put(`/api/days/${monday}/extras/${copy}`)
  await remove(`/api/days/${monday}/extras/${copy}`)
  await put(`/api/days/${monday}/exercises/${copy}`, { setsDone: 1 })
  await put(`/api/days/2026-11-30/exercises/${squat}/skip`)
  await remove(`/api/days/2026-11-30/exercises/${squat}/skip`)
  await put(`/api/days/2026-11-30/exercises/${squat}/instead/${copy}`)
  await get('/api/days/2026-11-30')
  await remove(`/api/days/2026-11-30/exercises/${squat}/instead/${copy}`)
  await put('/api/days/2026-11-30/note', { note: 'Müde "heute"' })
  await put('/api/days/2026-11-30/efforts/0', { rpe: 7 })
  await put(`/api/days/2026-11-30/efforts/${pull}`, { rpe: 8 })
  await remove(`/api/days/2026-11-30/efforts/${pull}`)
  await put(`/api/days/${monday}/exercises/${pull}/setting`, { value: 30, before: 40 })
  const { id: milestone } = await post('/api/milestones', { date: '2026-12-01', exerciseId: pull, reps: 1, weightKg: 30, note: 'max' })
  await put(`/api/milestones/${milestone}`, { date: '2026-12-02', exerciseId: pull, reps: 1, weightKg: 31, note: 'max' })
  const { id: extra } = await post('/api/milestones', { date: '2026-11-01', note: 'first climb' })
  await remove(`/api/milestones/${extra}`)
  const { id: red } = await post('/api/bands', { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
  await put(`/api/bands/${red}`, { name: 'Red', colour: 'red', minKg: 7, maxKg: 17, owned: 1, archived: false })
  const colours = [{ name: 'yellow', swatch: 'yellow' }, { name: 'blue', swatch: 'blue' }] // prettier-ignore
  const gym = await post('/api/gyms', { name: 'hall', colours })
  await put(`/api/gyms/${gym.id}`, { name: 'the hall', archived: false, colours: gym.colours })
  await put(`/api/days/${monday}/exercises/${copy}/sets/1`, { reps: 8, bands: [red] })
  await put(`/api/days/${monday}/exercises/${pull}/climbs/${gym.colours[1].id}`, { flashes: 1, sends: 2, tries: 3 })
  await put('/api/days/2026-11-30/training-minutes/02054', { minutes: 25 })
  await get('/api/days/2026-11-30/activities')
  await remove('/api/days/2026-11-30/training-minutes/02054')

  // Body
  await get('/api/profile/defaults')
  const person = { sex: 'female', birthDate: '1990-01-01', heightCm: 170, pal: 1.5, goal: 'cut', goalMode: 'rate', ratePct: 0.5, goalWeightKg: 60 }
  await put('/api/profile', { validFrom: '2026-10-01', ...person })
  await put('/api/profile', { validFrom: '2026-11-20', ...person, pal: 1.6 })
  await put('/api/profile', { validFrom: '2026-11-20', ...person, heightCm: 'tall' }, { status: 400 })
  for (let i = 0; i < 39; i++) await put(`/api/weights/${day(i)}`, { kg: Math.round((70 - i * 0.05 + (i % 3) * 0.2) * 100) / 100 })
  await put('/api/weights/2026-12-08', { kg: 82 })
  await remove('/api/weights/2026-12-08')
  await put('/api/waist/2026-11-02', { cm: 80, neckCm: 35 })
  await put('/api/waist/2026-11-23', { cm: 79 })
  await remove('/api/waist/2026-11-23')
  await get('/api/activities/search?q=yoga')
  const { id: walk } = await post('/api/days/2026-11-10/activities', { code: '17200', minutes: 45, note: 'walk' })
  await post(`/api/days/${monday}/activities`, { code: '01015', minutes: 30 })
  await remove(`/api/activities/${walk}`)

  // Food
  await get('/api/foods/country')
  await put('/api/foods/country', { code: 'GB' })
  await put('/api/foods/country', { code: 'DE' })
  const { foodId: skyr } = await post('/api/your-foods', {
    name: 'Skyr',
    brand: 'Dairy',
    unit: 'g',
    nutrients: { kcal: 63, protein: 11, carbs: 4, fat: 0.2 },
    portions: [{ name: 'cup', amount: 150 }],
    barcodes: ['4056489000000'],
  })
  const { foodId: oats } = await post('/api/your-foods', { name: 'Oats', unit: 'g', nutrients: { kcal: 370, protein: 13, carbs: 59, fat: 7 } })
  const { foodId: unused } = await post('/api/your-foods', { name: 'Unused', unit: 'ml', nutrients: { kcal: 40 } })
  await post('/api/your-foods', { name: '', unit: 'g' }, { status: 400 })
  await put(`/api/your-foods/${unused}`, { name: 'Never used', unit: 'ml', nutrients: { kcal: 41 }, favourite: true })
  await remove(`/api/your-foods/${unused}`)
  const { foodId: recipe } = await post('/api/recipes', { name: 'Porridge', servings: 2, ingredients: [{ foodId: oats, amount: 80 }, { foodId: skyr, portionName: 'cup', portionCount: 1 }] }) // prettier-ignore
  await put(`/api/recipes/${recipe}`, { name: 'Big porridge', servings: 2, ingredients: [{ foodId: oats, amount: 120 }] })
  const { id: combo } = await post('/api/combos', { name: 'Breakfast', favourite: true, items: [{ foodId: skyr, amount: 150 }, { foodId: oats, amount: 60 }] }) // prettier-ignore
  await put(`/api/combos/${combo}`, { name: 'Early breakfast', favourite: false, items: [{ foodId: skyr, amount: 160 }] })
  const { id: combo2 } = await post('/api/combos', { name: 'Never', items: [{ foodId: skyr, amount: 1 }] })
  await remove(`/api/combos/${combo2}`)
  for (const date of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    await post(`/api/days/${date}/diary`, { meal: 'breakfast', foodId: oats, amount: 60 })
    await post(`/api/days/${date}/diary`, { meal: 'lunch', foodId: skyr, portionName: 'cup', portionCount: 2 })
  }
  await post(`/api/days/${monday}/diary`, { meal: 'lunch', foodId: 999, amount: 1 }, { status: 404 })
  const { id: quick } = await post('/api/days/2026-12-04/diary', { meal: 'snacks', quick: { name: 'cake', nutrients: { kcal: 300 } } })
  await put(`/api/diary/${quick}`, { name: 'cheesecake' })
  await remove(`/api/diary/${quick}`)
  await post('/api/days/2026-12-04/diary/combo', { comboId: combo, meal: 'breakfast' })
  await post('/api/days/2026-12-05/diary', { meal: 'dinner', foodId: recipe, portionName: 'Portion' })
  await post('/api/days/2026-12-06/diary/copy', { from: '2026-12-01' })
  for (let i = 11; i < 39; i++) {
    if (day(i) < '2026-12-01') await post(`/api/days/${day(i)}/diary`, { meal: 'dinner', quick: { name: 'dinner', nutrients: { kcal: 2400 } } })
    await put(`/api/days/${day(i)}/status`, { complete: true })
  }
  await put('/api/meals', [{ key: 'breakfast', name: 'morning' }])
  for (const q of ['milch', 'Apfel', 'käse', 'müsli', 'haferflocken', 'ei', 'mozzarella', 'brot roh', 'a', 'nutella 400', 'skyr'])
    await get(`/api/foods/search?q=${encodeURIComponent(q)}`)
  await get('/api/foods/barcode/0021200001741')
  await get('/api/foods/ref/bls:C133000')
  await post(`/api/days/${monday}/diary`, { meal: 'lunch', refId: 'off:0021200001741', amount: 125 }) // (copied from the reference foods)
  await post(`/api/days/${monday}/diary`, { meal: 'lunch', refId: 'bls:C133000', amount: 50 })
  // (Open Food Facts asked: testing/fake-off.ts)
  await get('/api/foods/barcode/4000000000010')
  await get('/api/foods/barcode/4000000000027', { status: 404 })
  await get('/api/foods/search-other?q=skyr')
  await get('/api/foods/ref/off:5000000000019')
  await post(`/api/days/${monday}/diary`, { meal: 'lunch', refId: 'off:4000000000010', amount: 100 })
  await post('/api/adaptive-tdee/2026-12-07/accept')
  await post('/api/adaptive-tdee/2026-12-07/formula')
  await get('/api/adaptive-tdee/yesterday', { status: 400 })

  // Supplements
  const { id: creatine } = await post('/api/supplements', { name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  const { id: omega } = await post('/api/supplements', { name: 'Omega-3', dose: 2, unit: 'capsule', step: 1, slot: 'lunch' })
  await put(`/api/supplements/${omega}`, { name: 'Omega-3', dose: 3, unit: 'capsule', step: 1, slot: 'dinner' })
  await put('/api/supplements/slots/lunch', { remindBy: '14:00' })
  for (let d = 1; d <= 7; d++) await put(`/api/supplements/${creatine}/intake/2026-12-0${d}`, d < 3 ? { amount: 20 } : {})
  await remove(`/api/supplements/${creatine}/intake/2026-12-05`)
  await post(`/api/supplements/${omega}/period`, { from: '2026-11-20', to: '2026-11-30', amount: 1 })
  await get(`/api/supplements/${omega}/intake?from=2026-11-01&to=2026-12-07`)
  const { id: never } = await post('/api/supplements', { name: 'Never', dose: 1, unit: 'g' })
  await remove(`/api/supplements/${never}`)

  // A skill: followed, its step planned and trained, up, back, and no longer followed
  await get('/api/skills')
  await put('/api/skills/front-lever/followed')
  await put('/api/skills/no-such-skill/followed', undefined, { status: 404 })
  await post('/api/skills/front-lever/step', { to: 'tuck-front-lever', weekdays: [2, 4] })
  const own: { id: number; libraryId: string | null }[] = await get('/api/exercises')
  const tuck = own.find(({ libraryId }) => libraryId === 'tuck-front-lever')!.id
  for (const date of ['2026-12-03', '2026-12-05'])
    for (const n of [1, 2, 3]) {
      await put(`/api/days/${date}/exercises/${tuck}`, { setsDone: n })
      await put(`/api/days/${date}/exercises/${tuck}/sets/${n}`, { reps: 15 })
    }
  const { entries } = await get('/api/days/2026-12-08')
  expect(entries).toContainEqual(expect.objectContaining({ exerciseId: tuck, skill: expect.objectContaining({ standing: 'ready' }) }))
  await get('/api/skills/front-lever/step?to=advanced-tuck-front-lever&from=tuck-front-lever')
  await post('/api/skills/front-lever/step', { to: 'advanced-tuck-front-lever', from: 'tuck-front-lever' })
  await get('/api/skills/front-lever')
  await post('/api/skills/front-lever/step', { to: 'tuck-front-lever', from: 'advanced-tuck-front-lever' })
  await post('/api/skills/front-lever/step', { to: 'front-lever', from: 'straddle-front-lever' }, { status: 409 })
  await get('/api/plans')
  await get('/api/days/2026-12-08')
  await remove('/api/skills/front-lever/followed')

  // Everything read
  for (const url of [
    '/api/setup', '/api/settings', '/api/groups', '/api/exercises', `/api/exercises/${pull}/sessions`, '/api/plans', '/api/plan', `/api/plan?plan=${plan2}`,
    '/api/holidays', '/api/days/2026-11-30', `/api/days/${monday}`, '/api/days/2026-12-23', `/api/weeks/${monday}`, `/api/weeks/${monday}?from=2026-12-09`,
    `/api/history/${monday}?weeks=8`, '/api/milestones', '/api/records', '/api/bands', '/api/gyms', '/api/climbs', '/api/export.csv', '/api/profile',
    '/api/profile?date=2026-11-15', '/api/profile/versions', '/api/weights?from=2026-10-01&to=2026-12-31', '/api/weight/2026-11-14', '/api/waist',
    '/api/waist/2026-11-12', `/api/days/${monday}/activities`, '/api/training-activities', '/api/energy/2026-12-01', `/api/energy/${monday}`,
    `/api/adaptive-tdee/${monday}`, `/api/nutrition-history?from=2026-11-01&to=${monday}`, `/api/check-in/${monday}`, '/api/foods/country', '/api/foods/status',
    '/api/foods/search?q=skyr', `/api/foods/search?q=skyr&meal=breakfast&date=${monday}`, '/api/foods/barcode/4056489000000', '/api/your-foods',
    '/api/your-foods?archived=1', '/api/your-foods?q=oat', `/api/your-foods/${skyr}`, '/api/recipes', `/api/recipes/${recipe}`, '/api/combos', '/api/combos?q=early',
    `/api/combos/suggestions?meal=breakfast&date=${monday}`, `/api/combos/${combo}`, '/api/meals', '/api/days/2026-12-01/diary', '/api/days/2026-12-06/diary',
    '/api/days/2026-12-01/status', '/api/days/2026-12-08/status', `/api/diary/suggestions?meal=lunch&date=${monday}`, '/api/export-diary.csv', '/api/supplements',
    '/api/supplements?archived=1', '/api/supplements/slots', '/api/supplements/day/2026-12-02', '/api/export.json',
  ]) await get(url) // prettier-ignore

  // Last, what takes much with it
  await remove(`/api/days/${monday}/exercises/${pull}`)
  await remove(`/api/holidays/${holiday}`)
  await remove(`/api/plans/${plan2}`)
  await remove(`/api/exercises/${squat}`)
  await get('/api/export.json')

  // Every route there is was asked: a new one is a line above, or the app without a server may not have what it needs.
  expect(app.routes.map(({ method, path }) => `${method} ${path}`).filter((route) => !answered.has(route))).toEqual([])
})

test('what goes for every request is as on the server: its body, whose it is, one sent again', async () => {
  await put('/api/weights/2026-12-10', undefined, { text: '{"kg": 70', status: 400 })
  await put('/api/weights/2026-12-10', undefined, { text: '"70"', status: 400 })
  await put('/api/weights/2026-12-10', undefined, { text: '', status: 400 })
  await put('/api/weights/2026-12-10', undefined, { status: 400 })
  await post('/api/groups', { name: 'a\0b' }, { status: 400, headers: { 'accept-language': 'de-DE' } })
  await get('/api/your-foods?q=%00', { status: 400 })
  await get('/api/days/%E0%A4%A', { status: 400 })
  await get('/API/Groups/')
  await get('/api/groups', { headers: { 'x-pumpernickel-person': 'someone-else' }, status: 401 })
  const again = { headers: { 'idempotency-key': 'sent-twice' } }
  const first = await post('/api/groups', { name: 'Only once' }, again)
  expect(await post('/api/groups', { name: 'Only once' }, again)).toEqual(first)
  await put(`/api/groups/${first.id}`, { name: 'Only once' }, { ...again, status: 422 })
  await remove(`/api/groups/${first.id}`, { headers: { 'idempotency-key': 'no-body' } })
  await remove(`/api/groups/${first.id}`, { headers: { 'idempotency-key': 'no-body' } })
  await post('/api/groups', { name: 'x' }, { headers: { 'idempotency-key': 'k'.repeat(101) }, status: 400 })
})
