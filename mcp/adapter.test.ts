// The MCP adapter (adapter.ts, tools.ts, api.ts) with a fake fetch at its edge, through the SDK's client over an
// in-memory transport: each tool's request (method, path, query, body, the token), what the tools answer, a server's
// refusal as a tool error, which tools a token's scope gets, and what stops the start. That the requests are the ones
// the real routes take is pinned once, by the join test in server.test.ts.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createAdapter } from './adapter.ts'
import { createApi } from './api.ts'

const token = 'pn_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const base = 'http://pi.test:3003'

type Sent = { method: string; url: string; headers: Record<string, string>; body: unknown }
type Answer = { status?: number; body?: unknown; text?: string }

/** A fetch that records what is sent and answers with answer (default: 200 and {}); /api/me/token is a write token's. */
function fakeFetch(answer: (sent: Sent) => Answer | undefined = () => undefined) {
  const sent: Sent[] = []
  const fake = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const one = {
      method: init.method ?? 'GET',
      url: String(input),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    }
    sent.push(one)
    const fallback: Answer = one.url.endsWith('/api/me/token')
      ? { body: { id: 't1', name: 'Claude', scope: 'write', createdAt: '', expiresAt: null } }
      : { body: {} }
    const { status = 200, body, text } = answer(one) ?? fallback
    return new Response(status === 204 ? null : (text ?? JSON.stringify(body)), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch
  return { sent, fetch: fake }
}

/** The adapter for env, started and connected to a client. */
async function connect(env: Record<string, string | undefined>, fetch: typeof globalThis.fetch) {
  const server = await createAdapter(env, fetch)
  const client = new Client({ name: 'test', version: '1' })
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  onTestFinished(() => client.close())
  return client
}

const text = (result: Awaited<ReturnType<Client['callTool']>>) => (result.content as { type: string; text: string }[])[0].text

const food = {
  foodId: 122,
  name: 'Soja Protein Crispies',
  unit: 'g',
  nutrients: { kcal: 380, protein: 58, carbs: 20, sugar: 2, fat: 5, saturatedFat: 1, fibre: 4, salt: 1 },
}

// [tool, arguments, method, path (after the base URL, with its query), body sent]
const requests: [string, Record<string, unknown>, string, string, unknown][] = [
  ['whoami', {}, 'GET', '/api/me', undefined],
  ['search_foods', { query: 'Hafer & Soja', limit: 5 }, 'GET', '/api/foods/search?q=Hafer+%26+Soja&limit=5', undefined],
  ['search_foods', { query: 'Hafer' }, 'GET', '/api/foods/search?q=Hafer', undefined],
  ['get_food', { id: 121 }, 'GET', '/api/your-foods/121', undefined],
  ['update_food', { id: 121, name: 'Mini Hafer', favourite: true }, 'PUT', '/api/your-foods/121', { name: 'Mini Hafer', favourite: true }],
  ['archive_food', { id: 121 }, 'DELETE', '/api/your-foods/121', undefined],
  [
    'create_food',
    { name: 'Soja Natur', brand: 'Edeka Bio', unit: 'ml', nutrients: { kcal: 39, protein: 3.8 }, portions: [{ name: 'Glas', amount: 200 }] },
    'POST',
    '/api/your-foods',
    { name: 'Soja Natur', brand: 'Edeka Bio', unit: 'ml', nutrients: { kcal: 39, protein: 3.8 }, portions: [{ name: 'Glas', amount: 200 }] },
  ],
  ['list_recipes', {}, 'GET', '/api/recipes', undefined],
  ['list_recipes', { query: 'Hafer', archived: true }, 'GET', '/api/recipes?q=Hafer&archived=1', undefined],
  ['get_recipe', { id: 7 }, 'GET', '/api/recipes/7', undefined],
  [
    'create_recipe',
    {
      name: 'Mini Hafer Frühstück',
      servings: 1,
      ingredients: [
        { foodId: 53, amount: 100 },
        { refId: 'bls:C133000', portionName: 'Scheibe', portionCount: 2 },
      ],
    },
    'POST',
    '/api/recipes',
    {
      name: 'Mini Hafer Frühstück',
      servings: 1,
      ingredients: [
        { foodId: 53, amount: 100 },
        { refId: 'bls:C133000', portionName: 'Scheibe', portionCount: 2 },
      ],
    },
  ],
  [
    'update_recipe',
    { id: 7, cookedWeight: null, ingredients: [{ foodId: 41, amount: 30 }] },
    'PUT',
    '/api/recipes/7',
    { cookedWeight: null, ingredients: [{ foodId: 41, amount: 30 }] },
  ],
  ['get_day', { date: '2026-12-20' }, 'GET', '/api/days/2026-12-20/diary', undefined],
  [
    'log_food',
    { date: '2026-12-20', meal: 'breakfast', foodId: 7, portionName: 'Portion', portionCount: 1 },
    'POST',
    '/api/days/2026-12-20/diary',
    { meal: 'breakfast', foodId: 7, portionName: 'Portion', portionCount: 1 },
  ],
  [
    'log_food',
    { date: '2026-12-21', meal: 'snacks', refId: 'off:4001', amount: 30 },
    'POST',
    '/api/days/2026-12-21/diary',
    { meal: 'snacks', refId: 'off:4001', amount: 30 },
  ],
  ['update_entry', { id: 3, meal: 'lunch', amount: 150 }, 'PUT', '/api/diary/3', { meal: 'lunch', amount: 150 }],
  ['delete_entry', { id: 3 }, 'DELETE', '/api/diary/3', undefined],
  // Training.
  ['get_training_day', { date: '2026-12-23' }, 'GET', '/api/days/2026-12-23', undefined],
  ['skip_exercise', { date: '2026-12-23', exerciseId: 4 }, 'PUT', '/api/days/2026-12-23/exercises/4/skip', undefined],
  ['unskip_exercise', { date: '2026-12-23', exerciseId: 4 }, 'DELETE', '/api/days/2026-12-23/exercises/4/skip', undefined],
  ['undo_swap', { date: '2026-12-23', exerciseId: 4, insteadId: 9 }, 'DELETE', '/api/days/2026-12-23/exercises/4/instead/9', undefined],
  ['set_effort', { date: '2026-12-23', rpe: 7 }, 'PUT', '/api/days/2026-12-23/efforts/0', { rpe: 7 }],
  ['set_effort', { date: '2026-12-23', rpe: null }, 'DELETE', '/api/days/2026-12-23/efforts/0', undefined],
  ['set_effort', { date: '2026-12-23', exerciseId: 9, rpe: null }, 'DELETE', '/api/days/2026-12-23/efforts/9', undefined],
  [
    'set_day_note',
    { date: '2026-12-23', note: 'No harness: dips at body weight.' },
    'PUT',
    '/api/days/2026-12-23/note',
    { note: 'No harness: dips at body weight.' },
  ],
  ['remove_extra', { date: '2026-12-23', exerciseId: 4 }, 'DELETE', '/api/days/2026-12-23/exercises/4', undefined],
  ['list_exercises', {}, 'GET', '/api/exercises', undefined],
  ['create_exercise', { name: ' Nordic curl negatives ' }, 'POST', '/api/exercises', { name: 'Nordic curl negatives', groupIds: [] }],
  ['create_exercise', { name: 'Nordic curl negatives', groupIds: [5, 6] }, 'POST', '/api/exercises', { name: 'Nordic curl negatives', groupIds: [5, 6] }],
  [
    'create_exercise',
    { name: 'Dips', groupIds: [1, 2], secondaryGroupIds: [2] },
    'POST',
    '/api/exercises',
    { name: 'Dips', groupIds: [1, 2], secondaryGroupIds: [2] },
  ],
  ['create_exercise', { name: 'Dips', equipment: ['dip-bars'] }, 'POST', '/api/exercises', { name: 'Dips', groupIds: [], equipment: ['dip-bars'] }],
  ['copy_exercise', { exerciseId: 4, name: 'Ring dips' }, 'POST', '/api/exercises/4/copy', { name: 'Ring dips' }],
  ['get_week', { date: '2026-12-23' }, 'GET', '/api/weeks/2026-12-23', undefined],
  ['list_muscle_groups', {}, 'GET', '/api/groups', undefined],
  ['list_bands', {}, 'GET', '/api/bands', undefined],
  ['list_gyms', {}, 'GET', '/api/gyms', undefined],
  [
    'create_gym',
    { name: 'Boulder hall', colours: [{ name: 'Yellow', swatch: 'yellow' }] },
    'POST',
    '/api/gyms',
    { name: 'Boulder hall', colours: [{ name: 'Yellow', swatch: 'yellow' }] },
  ],
  ['link_exercise', { exerciseId: 4, libraryId: 'dip' }, 'PUT', '/api/exercises/4/library', { libraryId: 'dip' }],
  ['link_exercise', { exerciseId: 4, libraryId: null }, 'PUT', '/api/exercises/4/library', { libraryId: null }],
  ['get_training_settings', {}, 'GET', '/api/settings', undefined],
  ['update_training_settings', { equipment: ['bands'], secondarySets: 'half' }, 'PUT', '/api/settings', { equipment: ['bands'], secondarySets: 'half' }],
  ['update_training_settings', { equipment: null }, 'PUT', '/api/settings', { equipment: null }],
  ['get_check_in', { date: '2026-12-21' }, 'GET', '/api/check-in/2026-12-21', undefined],
  ['get_sessions', { exerciseId: 4 }, 'GET', '/api/exercises/4/sessions', undefined],
  ['get_records', {}, 'GET', '/api/records', undefined],
  ['list_plans', {}, 'GET', '/api/plans', undefined],
  ['get_plan', { planId: 3 }, 'GET', '/api/plan?plan=3', undefined],
  [
    'add_plan_entry',
    { planId: 3, weekday: 3, exerciseId: 4, sets: '3', reps: '12–15' },
    'POST',
    '/api/plan',
    { planId: 3, weekday: 3, exerciseId: 4, sets: '3', reps: '12–15', notes: '', optional: false },
  ],
  [
    'add_plan_entry',
    { planId: 3, weekday: 2, exerciseId: 9, sets: '1', reps: '~2 h', notes: 'Gym near the beach', optional: true, minutes: 120 },
    'POST',
    '/api/plan',
    { planId: 3, weekday: 2, exerciseId: 9, sets: '1', reps: '~2 h', notes: 'Gym near the beach', optional: true, minutes: 120 },
  ],
  ['order_plan_day', { planId: 3, weekday: 3, entryIds: [12, 10, 11] }, 'PUT', '/api/plans/3/days/3/order', { entryIds: [12, 10, 11] }],
  ['list_holidays', {}, 'GET', '/api/holidays', undefined],
  ['create_holiday', { startsOn: '2026-12-23', endsOn: '2026-12-31' }, 'POST', '/api/holidays', { startsOn: '2026-12-23', endsOn: '2026-12-31' }],
  [
    'create_holiday',
    { startsOn: '2026-12-23', endsOn: '2026-12-31', note: 'Lanzarote' },
    'POST',
    '/api/holidays',
    { startsOn: '2026-12-23', endsOn: '2026-12-31', note: 'Lanzarote' },
  ],
  ['delete_holiday', { holidayId: 3 }, 'DELETE', '/api/holidays/3', undefined],
  ['keep_apart', { holidayId: 3, exerciseId: 4, apart: true }, 'PUT', '/api/holidays/3/apart/4', undefined],
  ['keep_apart', { holidayId: 3, exerciseId: 4, apart: false }, 'DELETE', '/api/holidays/3/apart/4', undefined],
  ['follow_skill', { skillId: 'front-lever' }, 'PUT', '/api/skills/front-lever/followed', undefined],
  ['follow_skill', { skillId: 'front-lever', follow: false }, 'DELETE', '/api/skills/front-lever/followed', undefined],
]

test.each(requests)('%s %j sends %s %s with the token', async (name, args, method, path, body) => {
  const { sent, fetch } = fakeFetch()
  const client = await connect({ PUMPERNICKEL_URL: `${base}/`, PUMPERNICKEL_TOKEN: token }, fetch)
  sent.length = 0 // the start's GET /api/me/token
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError).toBeFalsy()
  expect(sent.map(({ method, url, body }) => ({ method, url, body }))).toEqual([{ method, url: `${base}${path}`, body }])
  const [{ headers }] = sent
  expect(headers.authorization).toBe(`Bearer ${token}`)
  // A change says it is one (the server's check of a change: JSON, or X-Pumpernickel: 1 for one without a body).
  if (method !== 'GET') expect(headers['x-pumpernickel']).toBe('1')
  if (body !== undefined) expect(headers['content-type']).toBe('application/json')
})

test('update_food changes only the nutrients given: the others are sent as the food has them', async () => {
  const { sent, fetch } = fakeFetch(({ method }) => (method === 'GET' ? { body: food } : { body: { ...food, nutrients: { ...food.nutrients, protein: 56 } } }))
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0 // the start's GET /api/me
  await client.callTool({ name: 'update_food', arguments: { id: 122, nutrients: { protein: 56, salt: null } } })
  expect(sent.map(({ method, url, body }) => ({ method, url, body }))).toEqual([
    { method: 'GET', url: `${base}/api/your-foods/122`, body: undefined },
    {
      method: 'PUT',
      url: `${base}/api/your-foods/122`,
      body: { nutrients: { kcal: 380, protein: 56, carbs: 20, sugar: 2, fat: 5, saturatedFat: 1, fibre: 4, salt: null } },
    },
  ])
})

/** The requests sent, as method and URL after the base, with their bodies. */
const sentAs = (sent: Sent[]) => sent.map(({ method, url, body }) => ({ method, path: url.slice(base.length), body }))

/** Wednesday's dips on a holiday (3): its entries 10 and 11 (Saturday), and the day's entry of dips once logged. */
const holidayWeek = [
  { id: 10, weekday: 3, exerciseId: 4, sets: '3', reps: '12–15', notes: 'No harness', optional: false, minutes: null, apart: true },
  { id: 11, weekday: 6, exerciseId: 4, sets: '3', reps: '12–15', notes: '', optional: false, minutes: 30, apart: true },
]
const dipsLogged = { exerciseId: 4, name: 'Dips', setsDone: 4, extra: false, apart: true, details: [{ setNumber: 1, reps: 15 }] }

test('log_sets sets the sets done, then notes each set given (a field left out is none), and answers the day’s entry', async () => {
  const { sent, fetch } = fakeFetch(({ method, url }) =>
    method === 'GET' && url.endsWith('/api/days/2026-12-23') ? { body: { date: '2026-12-23', entries: [{ exerciseId: 2 }, dipsLogged] } } : { status: 204 },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0 // the start's GET /api/me
  const result = await client.callTool({
    name: 'log_sets',
    arguments: {
      date: '2026-12-23',
      exerciseId: 4,
      setsDone: 4,
      sets: [
        { setNumber: 1, reps: 15 },
        { setNumber: 4, reps: 13, weightKg: -10, easierReps: 2, timedReps: 5, bands: [7, 3] },
      ],
    },
  })
  expect(result.isError).toBeFalsy()
  expect(JSON.parse(text(result))).toEqual(dipsLogged)
  const none = { reps: null, weightKg: null, easierReps: null, timedReps: null, bands: null }
  expect(sentAs(sent)).toEqual([
    { method: 'PUT', path: '/api/days/2026-12-23/exercises/4', body: { setsDone: 4 } },
    { method: 'PUT', path: '/api/days/2026-12-23/exercises/4/sets/1', body: { ...none, reps: 15 } },
    { method: 'PUT', path: '/api/days/2026-12-23/exercises/4/sets/4', body: { reps: 13, weightKg: -10, easierReps: 2, timedReps: 5, bands: [7, 3] } },
    { method: 'GET', path: '/api/days/2026-12-23', body: undefined },
  ])
  // Without sets: only the sets done (an exercise logged as a count).
  sent.length = 0
  await client.callTool({ name: 'log_sets', arguments: { date: '2026-12-23', exerciseId: 4, setsDone: 0 } })
  expect(sentAs(sent).map(({ method, path }) => `${method} ${path}`)).toEqual(['PUT /api/days/2026-12-23/exercises/4', 'GET /api/days/2026-12-23'])
})

test('log_climbs notes each colour whole (a count left out is 0) and answers the day’s entry; failing part way it says what was noted', async () => {
  const entry = { exerciseId: 4, setsDone: 1, climbs: [{ colourId: 3, flashes: 4, sends: 0, tries: 1 }] }
  const { sent, fetch } = fakeFetch(({ method, url }) =>
    url.endsWith('/climbs/9')
      ? { status: 404, body: { error: 'There is no such colour.' } }
      : method === 'GET' && url.endsWith('/api/days/2026-12-23')
        ? { body: { entries: [entry] } }
        : { status: 204 },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const log = (...climbs: object[]) => client.callTool({ name: 'log_climbs', arguments: { date: '2026-12-23', exerciseId: 4, climbs } })
  sent.length = 0
  expect(JSON.parse(text(await log({ colourId: 3, flashes: 4, tries: 1 }, { colourId: 5, sends: 2 })))).toEqual(entry)
  expect(sentAs(sent)).toEqual([
    { method: 'PUT', path: '/api/days/2026-12-23/exercises/4/climbs/3', body: { flashes: 4, sends: 0, tries: 1 } },
    { method: 'PUT', path: '/api/days/2026-12-23/exercises/4/climbs/5', body: { flashes: 0, sends: 2, tries: 0 } },
    { method: 'GET', path: '/api/days/2026-12-23', body: undefined },
  ])
  const failed = await log({ colourId: 3, flashes: 4 }, { colourId: 9, sends: 1 }, { colourId: 5, sends: 1 })
  expect(failed.isError).toBe(true)
  expect(text(failed)).toBe(
    'Noted for exercise 4 on 2026-12-23: colour 3; colour 9 was not (Pumpernickel answered 404: There is no such colour.), nor any after it. ' +
      'Correct it and call log_climbs again with all the colours: repeating sets the same values, adding nothing.',
  )
  expect(text(await log({ colourId: 9, sends: 1 }))).toBe('Pumpernickel answered 404: There is no such colour.')
})

/** Dips (4), an exercise of one's own, and what the server answers for it. */
const dips = {
  id: 4,
  name: 'Dips',
  groupIds: [1, 2],
  secondaryGroupIds: [2],
  measure: 'reps',
  track: 'weighted',
  assisted: false,
  easier: null,
  bodyweight: true,
  ownEffort: false,
  timer: null,
  setting: null,
  restSeconds: null,
  countsReps: false,
  archived: false,
  libraryId: null,
  equipment: null,
}

/** A client against a server that answers these GETs, and every change with {}; ask runs a tool. */
async function against(answers: Record<string, unknown>) {
  const { sent, fetch } = fakeFetch(({ method, url }) =>
    method === 'GET' && url.slice(base.length) in answers ? { body: answers[url.slice(base.length)] } : undefined,
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0
  const ask = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args })
    return { isError: !!result.isError, text: text(result), json: () => JSON.parse(text(result)) }
  }
  return { ask, changes: () => sentAs(sent).filter(({ method }) => method !== 'GET') }
}

test('set_effort notes an exercise’s own effort only where it has one: for any other it would be shown nowhere, so it is refused, nothing sent', async () => {
  const { ask, changes } = await against({ '/api/exercises': [dips, { ...dips, id: 9, name: 'Bouldering', ownEffort: true }] })
  const effort = (exerciseId: number) => ask('set_effort', { date: '2026-12-23', exerciseId, rpe: 8 })
  expect(await effort(4)).toMatchObject({ isError: true, text: 'Dips has no effort of its own: leave exerciseId out for the day’s, which it shares.' })
  expect(await effort(5)).toMatchObject({ isError: true, text: 'There is no exercise 5: list_exercises lists them, with their ids.' })
  expect(changes()).toEqual([])
  expect((await effort(9)).json()).toEqual({ rpe: 8 })
  expect(changes()).toEqual([{ method: 'PUT', path: '/api/days/2026-12-23/efforts/9', body: { rpe: 8 } }])
})

test('update_exercise sends what the route needs every time and only the fields given; helping groups that can’t be, or an unknown exercise, are refused, nothing sent', async () => {
  const { ask, changes } = await against({ '/api/exercises': [dips] })
  await ask('update_exercise', { exerciseId: 4, restSeconds: 180, equipment: ['dip-bars'] })
  await ask('update_exercise', { exerciseId: 4, name: 'Ring dips', archived: true })
  await ask('update_exercise', { exerciseId: 4, groupIds: [1, 2, 3], secondaryGroupIds: [2, 3], restSeconds: null })
  const kept = { name: 'Dips', groupIds: [1, 2], measure: 'reps', archived: false }
  expect(changes()).toEqual([
    { method: 'PUT', path: '/api/exercises/4', body: { ...kept, restSeconds: 180, equipment: ['dip-bars'] } },
    { method: 'PUT', path: '/api/exercises/4', body: { ...kept, name: 'Ring dips', archived: true } },
    { method: 'PUT', path: '/api/exercises/4', body: { ...kept, groupIds: [1, 2, 3], secondaryGroupIds: [2, 3], restSeconds: null } },
  ])
  expect(await ask('update_exercise', { exerciseId: 5, name: 'X' })).toMatchObject({ isError: true, text: expect.stringContaining('no exercise 5') })
  for (const secondaryGroupIds of [[3], [1, 2]]) expect((await ask('update_exercise', { exerciseId: 4, secondaryGroupIds })).isError).toBe(true)
  expect((await ask('update_exercise', { exerciseId: 4 })).isError).toBe(true) // nothing to change
  expect(changes()).toHaveLength(3)
})

test('update_gym keeps what isn’t given; colours is the whole list in its order, and one left out is refused: archive it', async () => {
  const yellow = { id: 1, name: 'Yellow', swatch: 'yellow', archived: false }
  const blue = { id: 2, name: 'Blue', swatch: 'blue', archived: false }
  const { ask, changes } = await against({ '/api/gyms': [{ id: 7, name: 'Hall', archived: false, colours: [yellow, blue] }] })
  await ask('update_gym', { gymId: 7, name: 'Boulder hall' })
  await ask('update_gym', {
    gymId: 7,
    colours: [
      { id: 2, archived: true },
      { id: 1, name: 'Light yellow' },
      { name: 'Red', swatch: 'red' },
    ],
  })
  expect(changes()).toEqual([
    { method: 'PUT', path: '/api/gyms/7', body: { name: 'Boulder hall', archived: false, colours: [yellow, blue] } },
    {
      method: 'PUT',
      path: '/api/gyms/7',
      body: {
        name: 'Hall',
        archived: false,
        colours: [
          { ...blue, archived: true },
          { ...yellow, name: 'Light yellow' },
          { name: 'Red', swatch: 'red', archived: false },
        ],
      },
    },
  ])
  const missing = await ask('update_gym', { gymId: 7, colours: [{ id: 1 }] })
  expect(missing).toMatchObject({ isError: true, text: expect.stringContaining('Blue (2)') })
  for (const colours of [
    [{ id: 1 }, { id: 2 }, { id: 9 }],
    [{ id: 1 }, { id: 2 }, { name: 'Red' }],
  ])
    expect((await ask('update_gym', { gymId: 7, colours })).isError).toBe(true)
  expect((await ask('update_gym', { gymId: 8, name: 'X' })).isError).toBe(true)
  expect(changes()).toHaveLength(2)
})

test('the library: found by other names, muscle and equipment, in the language of the settings, with which are yours; its how-to and variations', async () => {
  const linked = { ...dips, id: 5, name: 'My pulls', libraryId: 'pull-up' }
  const { ask } = await against({ '/api/settings': { language: 'auto' }, '/api/exercises': [dips, linked] })
  const found = (await ask('list_library', { query: 'press ups' })).json()
  expect(found.exercises.map(({ id }: { id: string }) => id)).toContain('push-up')
  const pulls = (await ask('list_library', { muscleGroup: 'biceps', equipment: ['pull-up-bar'] })).json()
  expect(pulls.exercises.length).toBeGreaterThan(0)
  for (const { primary, needs } of pulls.exercises) {
    expect(primary).toContain('Biceps')
    expect(['', 'pull-up-bar']).toContain(needs.join())
  }
  expect((await ask('list_library', { muscleGroup: 'Wings' })).text).toContain('Quads')
  const all = (await ask('list_library', { limit: 5 })).json()
  expect(all.exercises).toHaveLength(5)
  expect(all.found).toBeGreaterThan(150)

  const pullUp = (await ask('get_library_exercise', { libraryId: 'pull-up' })).json()
  expect(pullUp).toMatchObject({ id: 'pull-up', name: 'Pull-up', yours: { exerciseId: 5, linked: true } })
  expect(pullUp.howTo.length).toBeGreaterThan(50)
  expect(pullUp.harder.name).toBeTruthy()
  expect((await ask('get_library_exercise', { libraryId: 'dip' })).json().yours).toEqual({ exerciseId: 4, name: 'Dips', linked: false }) // by its name
  expect((await ask('get_library_exercise', { libraryId: 'wing-flap' })).isError).toBe(true)

  const german = await against({ '/api/settings': { language: 'de-DE' }, '/api/exercises': [] })
  const liegestuetz = (await german.ask('get_library_exercise', { libraryId: 'push-up' })).json()
  expect(liegestuetz).toMatchObject({ name: 'Liegestütz', yours: null })
  expect(liegestuetz.howTo).not.toBe((await ask('get_library_exercise', { libraryId: 'push-up' })).json().howTo)
})

test('add_library_exercises adds them and answers yours; one of its name linked to nothing is not added, and it says so', async () => {
  const added = { ...dips, id: 9, name: 'Pike push-up', libraryId: 'pike-push-up' }
  const dip = { ...dips, name: 'Dip' }
  const { ask, changes } = await against({ '/api/settings': { language: 'en-GB' }, '/api/exercises': [dip, added] })
  const answer = (await ask('add_library_exercises', { libraryIds: ['pike-push-up', 'dip'] })).json()
  expect(changes()).toEqual([{ method: 'POST', path: '/api/setup/starter', body: { exercises: ['pike-push-up', 'dip'] } }])
  expect(answer).toEqual({ exercises: [added], notLinked: [{ libraryId: 'dip', exerciseId: 4, name: 'Dip' }] })
  expect((await ask('add_library_exercises', { libraryIds: ['wing-flap'] })).isError).toBe(true)
  expect(changes()).toHaveLength(1)
})

test('suggest_swaps goes by what is there: the holiday’s equipment, else the usual, or what is given; not what the day has already', async () => {
  // Worked example of the spec's swaps: with bands, a pull-up bar and a hangboard, pike push-ups for the military press.
  const press = { ...dips, id: 1, name: 'Military press', groupIds: [3], secondaryGroupIds: [], libraryId: 'overhead-press' }
  const day = (holiday: object | null, ...ids: number[]) => ({ holiday, entries: ids.map((exerciseId) => ({ exerciseId })) })
  const { ask } = await against({
    '/api/settings': { language: 'en-GB', equipment: ['dumbbells'] },
    '/api/exercises': [press],
    '/api/groups': [{ id: 3, name: 'Shoulders' }],
    '/api/days/2027-02-10': day({ equipment: ['bands', 'pull-up-bar', 'hangboard'] }, 1),
    '/api/days/2027-03-10': day(null, 1),
    '/api/days/2027-02-11': day({ equipment: null }),
  })
  type Swaps = { equipment: string[]; swaps: { libraryId?: string; name: string; needs: string[] }[] }
  const swaps = async (args: object) => (await ask('suggest_swaps', { exerciseId: 1, ...args })).json() as Swaps
  const away = await swaps({ date: '2027-02-10' })
  expect(away.equipment).toEqual(['bands', 'pull-up-bar', 'hangboard'])
  expect(away.swaps.slice(0, 3).map(({ libraryId }) => libraryId)).toContain('pike-push-up')
  for (const date of ['2027-03-10', '2027-02-11']) {
    const home = await swaps({ date })
    expect(home.equipment).toEqual(['dumbbells'])
    expect(home.swaps.every(({ needs }) => needs.every((one) => one === 'dumbbells'))).toBe(true)
  }
  expect((await swaps({ date: '2027-02-10', equipment: [] })).swaps.every(({ needs }) => needs.length === 0)).toBe(true)
  expect((await ask('suggest_swaps', { exerciseId: 2, date: '2027-02-10' })).isError).toBe(true)
})

test('the skills: steps and needs with their names, in the language of the settings, what an amount counts, and the steps each comes after', async () => {
  const summary = { id: 'front-lever', followed: true, step: 'advanced-tuck-front-lever', level: 2, levels: 4, done: false }
  const step = {
    exercise: 'straddle-front-lever',
    target: { sets: 3, amount: 10 },
    level: 3,
    state: 'open',
    exerciseId: null,
    tracked: true,
    planned: [],
    best: null,
  }
  const detail = {
    ...summary,
    needs: [{ exercise: 'pull-up', target: { sets: 1, amount: 8 }, met: true, before: null }],
    steps: [step],
    reachedBy: null as unknown,
    line: [{ date: '2026-12-01', exercise: 'tuck-front-lever', level: 1, amount: 9, value: 1.6 }],
  }
  const moved = { exerciseId: 9, planId: 3, startsOn: '2026-12-24', holidayUntil: null }
  const asked = async (language: string) => {
    const { fetch, sent } = fakeFetch(({ method, url }) => {
      const path = url.slice(base.length)
      if (path === '/api/settings') return { body: { language } }
      if (path === '/api/skills') return { body: [summary, { ...summary, id: 'a-newer-skill', step: 'a-newer-step' }] }
      return { body: method === 'POST' ? moved : detail }
    })
    const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
    const ask = async (name: string, args = {}) => JSON.parse(text(await client.callTool({ name, arguments: args })))
    return { ask, sent }
  }
  const { ask, sent } = await asked('en-GB')
  const front = {
    ...summary,
    name: 'Front lever',
    group: 'pull',
    buildsOn: ['pull-up'],
    opens: [],
    straightArm: true,
    step: { libraryId: 'advanced-tuck-front-lever', name: 'Advanced tuck front lever' },
  }
  // (One only a newer server knows: by its ids.)
  const { group: _group, buildsOn: _buildsOn, opens: _opens, ...plain } = front
  expect(await ask('list_skills')).toEqual([
    front,
    { ...plain, id: 'a-newer-skill', name: 'a-newer-skill', straightArm: false, step: { libraryId: 'a-newer-step', name: 'a-newer-step' } },
  ])
  expect(await ask('get_skill', { skillId: 'front-lever' })).toEqual({
    ...front,
    reachedBy: null,
    needs: [{ libraryId: 'pull-up', name: 'Pull-up', target: { sets: 1, amount: 8, measure: 'reps' }, met: true, before: null }],
    steps: [
      {
        libraryId: 'straddle-front-lever',
        name: 'Straddle front lever',
        target: { sets: 3, amount: 10, measure: 'seconds' },
        level: 3,
        after: ['advanced-tuck-front-lever'],
        state: 'open',
        exerciseId: null,
        tracked: true,
        planned: [],
        best: null,
      },
    ],
  })
  // What else the goal was reached by, with its name too.
  const reachedBy = async (by: unknown) => {
    detail.reachedBy = by
    return (await ask('get_skill', { skillId: 'front-lever' })).reachedBy
  }
  const sets = { date: '2026-12-12', amounts: [5, 5, 5], weighted: true }
  expect(await reachedBy({ ...sets, exercise: 'weighted-pull-up' })).toEqual({ ...sets, libraryId: 'weighted-pull-up', name: 'Weighted pull-up' })
  expect(await reachedBy({ date: '2026-12-12', skill: 'muscle-up' })).toEqual({ date: '2026-12-12', skillId: 'muscle-up', name: 'Bar muscle-up' })
  sent.length = 0
  const move = { to: 'straddle-front-lever', from: 'advanced-tuck-front-lever' }
  expect(await ask('move_step', { skillId: 'front-lever', ...move })).toEqual({
    step: { libraryId: 'straddle-front-lever', name: 'Straddle front lever' },
    ...moved,
  })
  expect(sentAs(sent).at(-1)).toEqual({ method: 'POST', path: '/api/skills/front-lever/step', body: move })
  const german = await asked('de-DE')
  expect((await german.ask('list_skills'))[0].name).not.toBe('')
  expect((await german.ask('get_skill', { skillId: 'handstand-push-up' })).needs[0].name).toBe('Klimmzug')
})

test('log_sets that fails part way says what was written and what was not, and that calling it again is safe', async () => {
  const bandsRefused = "A set's bands are up to 3 of your bands, each at most as often as you have it."
  const { sent, fetch } = fakeFetch(({ url }) =>
    url.endsWith('/sets/2') ? { status: 400, body: { error: bandsRefused } } : url.endsWith('/api/me') ? undefined : { status: 204 },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0
  const sets = [1, 2, 3].map((setNumber) => ({ setNumber, reps: 12, bands: [3] }))
  const failed = await client.callTool({ name: 'log_sets', arguments: { date: '2026-12-23', exerciseId: 4, setsDone: 3, sets } })
  expect(failed.isError).toBe(true)
  expect(text(failed)).toBe(
    `Exercise 4 on 2026-12-23 has 3 sets done now, and set 1 was noted; set 2 was not (Pumpernickel answered 400: ${bandsRefused}), nor the sets after it. ` +
      'Correct set 2 and call log_sets again with all the sets: repeating sets the same values, adding nothing.',
  )
  expect(sentAs(sent).map(({ path }) => path)).toEqual([
    '/api/days/2026-12-23/exercises/4',
    '/api/days/2026-12-23/exercises/4/sets/1',
    '/api/days/2026-12-23/exercises/4/sets/2',
  ])
  // The sets done refused: nothing was written, and the tool error is the server's.
  const { fetch: refusing } = fakeFetch(({ url }) => (url.endsWith('/api/me') ? undefined : { status: 400, body: { error: 'FOREIGN KEY constraint failed' } }))
  const other = await connect({ PUMPERNICKEL_URL: base }, refusing)
  const refused = await other.callTool({ name: 'log_sets', arguments: { date: '2026-12-23', exerciseId: 99, setsDone: 3, sets } })
  expect(text(refused)).toBe('Pumpernickel answered 400: FOREIGN KEY constraint failed')
  // Written, but the day not read back: it says so.
  const { fetch: unreadable } = fakeFetch(({ method, url }) =>
    url.endsWith('/api/me') ? undefined : method === 'GET' ? { status: 502, text: 'Bad Gateway' } : { status: 204 },
  )
  const late = await (
    await connect({ PUMPERNICKEL_URL: base }, unreadable)
  ).callTool({ name: 'log_sets', arguments: { date: '2026-12-23', exerciseId: 4, setsDone: 1 } })
  expect(late.isError).toBe(true)
  expect(text(late)).toBe('Exercise 4 on 2026-12-23 has 1 set done now, but the day could not be read back: Pumpernickel answered 502: Bad Gateway')
})

test('update_plan_entry reads the plan and sends the whole entry with only the fields given changed; one not in the plan is refused, nothing sent', async () => {
  const { sent, fetch } = fakeFetch(({ method, url }) =>
    method === 'GET' && url.endsWith('/api/plan?plan=3') ? { body: holidayWeek } : { body: { ...holidayWeek[0], reps: '15–20' } },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0
  const result = await client.callTool({ name: 'update_plan_entry', arguments: { planId: 3, entryId: 10, reps: '15–20', minutes: 20 } })
  expect(JSON.parse(text(result))).toEqual({ ...holidayWeek[0], reps: '15–20' })
  expect(sentAs(sent)).toEqual([
    { method: 'GET', path: '/api/plan?plan=3', body: undefined },
    { method: 'PUT', path: '/api/plan/10', body: { weekday: 3, exerciseId: 4, sets: '3', reps: '15–20', notes: 'No harness', optional: false, minutes: 20 } },
  ])
  sent.length = 0
  const missing = await client.callTool({ name: 'update_plan_entry', arguments: { planId: 3, entryId: 12, sets: '4' } })
  expect(missing.isError).toBe(true)
  expect(text(missing)).toBe('Plan 3 has no entry 12: get_plan lists its entries, with their ids.')
  expect(sentAs(sent).map(({ method }) => method)).toEqual(['GET'])
})

test('delete_plan_entry deletes an entry of the plan named; one not in it is refused, nothing deleted', async () => {
  const { sent, fetch } = fakeFetch(({ method }) => (method === 'GET' ? { body: holidayWeek } : { status: 204 }))
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0
  expect(JSON.parse(text(await client.callTool({ name: 'delete_plan_entry', arguments: { planId: 3, entryId: 11 } })))).toEqual({ deleted: true })
  expect(sentAs(sent).map(({ method, path }) => `${method} ${path}`)).toEqual(['GET /api/plan?plan=3', 'DELETE /api/plan/11'])
  sent.length = 0
  const missing = await client.callTool({ name: 'delete_plan_entry', arguments: { planId: 3, entryId: 5 } })
  expect(text(missing)).toBe('Plan 3 has no entry 5: get_plan lists its entries, with their ids.')
  expect(sentAs(sent).map(({ method }) => method)).toEqual(['GET'])
})

test('update_holiday sends the whole holiday with only the fields given changed; an unknown one is refused, nothing sent', async () => {
  const holiday = { id: 3, startsOn: '2026-12-23', endsOn: '2027-01-03', note: 'Lanzarote', apart: [4] }
  const { sent, fetch } = fakeFetch(({ method }) => (method === 'GET' ? { body: [holiday] } : { body: { ...holiday, endsOn: '2026-12-31' } }))
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0
  const result = await client.callTool({ name: 'update_holiday', arguments: { holidayId: 3, endsOn: '2026-12-31' } })
  expect(JSON.parse(text(result))).toEqual({ ...holiday, endsOn: '2026-12-31' })
  expect(sentAs(sent)).toEqual([
    { method: 'GET', path: '/api/holidays', body: undefined },
    { method: 'PUT', path: '/api/holidays/3', body: { startsOn: '2026-12-23', endsOn: '2026-12-31', note: 'Lanzarote' } },
  ])
  sent.length = 0
  await client.callTool({ name: 'update_holiday', arguments: { holidayId: 3, equipment: ['bands', 'pull-up-bar'] } })
  expect(sentAs(sent)[1].body).toEqual({ startsOn: '2026-12-23', endsOn: '2027-01-03', note: 'Lanzarote', equipment: ['bands', 'pull-up-bar'] })
  sent.length = 0
  const missing = await client.callTool({ name: 'update_holiday', arguments: { holidayId: 4, note: 'Tenerife' } })
  expect(text(missing)).toBe('There is no holiday 4: list_holidays lists them, with their ids.')
  expect(sentAs(sent).map(({ method }) => method)).toEqual(['GET'])
})

test('a training tool that changes something but answers nothing says what it did', async () => {
  const { fetch } = fakeFetch(({ url }) => (url.endsWith('/api/me') ? undefined : { status: 204 }))
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const day = { date: '2026-12-23', exerciseId: 4 }
  for (const [name, args, answer] of [
    ['skip_exercise', day, { skipped: true }],
    ['unskip_exercise', day, { skipped: false }],
    ['undo_swap', { ...day, insteadId: 9 }, { swapped: false }],
    ['set_effort', { date: '2026-12-23', rpe: 7 }, { rpe: 7 }],
    ['set_effort', { date: '2026-12-23', rpe: null }, { rpe: null }],
    ['set_day_note', { date: '2026-12-23', note: '' }, { note: '' }],
    ['remove_extra', day, { removed: true }],
    ['order_plan_day', { planId: 3, weekday: 3, entryIds: [11, 10] }, { entryIds: [11, 10] }],
    ['delete_holiday', { holidayId: 3 }, { deleted: true }],
    ['keep_apart', { holidayId: 3, exerciseId: 4, apart: true }, { apart: true }],
    ['keep_apart', { holidayId: 3, exerciseId: 4, apart: false }, { apart: false }],
    ['follow_skill', { skillId: 'front-lever' }, { followed: true }],
    ['follow_skill', { skillId: 'front-lever', follow: false }, { followed: false }],
  ] as const)
    expect(JSON.parse(text(await client.callTool({ name, arguments: args }))), `${name} ${JSON.stringify(args)}`).toEqual(answer)
})

test('training arguments a route cannot take, or would take as something other than asked, are refused before anything is sent', async () => {
  const { sent, fetch } = fakeFetch()
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0
  const day = { date: '2026-12-23', exerciseId: 4 }
  for (const [name, args, message] of [
    ['get_training_day', { date: '23.12.2026' }, undefined],
    ['get_training_day', { date: '2026-12-23/diary' }, undefined],
    ['log_sets', { ...day, setsDone: 1.5 }, undefined],
    ['log_sets', { ...day, setsDone: -1 }, undefined],
    ['log_sets', { ...day, setsDone: 2, sets: [{ setNumber: 3, reps: 10 }] }, 'Each set is one of the sets done: setNumber 1 to setsDone, once each.'],
    [
      'log_sets',
      {
        ...day,
        setsDone: 2,
        sets: [
          { setNumber: 1, reps: 10 },
          { setNumber: 1, reps: 9 },
        ],
      },
      'Each set is one of the sets done: setNumber 1 to setsDone, once each.',
    ],
    ['log_sets', { ...day, setsDone: 1, sets: [{ setNumber: 1, reps: 10.5 }] }, undefined],
    ['log_sets', { ...day, setsDone: 1, sets: [{ setNumber: 1, reps: 10000 }] }, undefined],
    ['log_sets', { ...day, setsDone: 1, sets: [{ setNumber: 1, weightKg: 1000.5 }] }, undefined],
    ['log_sets', { ...day, setsDone: 1, sets: [{ setNumber: 1, weightKg: -501 }] }, undefined],
    ['log_sets', { ...day, setsDone: 1, sets: [{ setNumber: 1, bands: [1, 2, 3, 4] }] }, undefined],
    ['log_sets', { ...day, setsDone: 1, sets: [{ setNumber: 1, kg: 20 }] }, undefined],
    ['log_climbs', { ...day, climbs: [] }, undefined],
    ['log_climbs', { ...day, climbs: [{ colourId: 3, flashes: 100 }] }, undefined],
    ['log_climbs', { ...day, climbs: [{ colourId: 3, sends: 1.5 }] }, undefined],
    ['log_climbs', { ...day, climbs: [{ colourId: 3, grade: '6A' }] }, undefined],
    [
      'log_climbs',
      {
        ...day,
        climbs: [
          { colourId: 3, flashes: 1 },
          { colourId: 3, sends: 1 },
        ],
      },
      'Each colour once: its row is noted whole.',
    ],
    ['set_effort', { date: '2026-12-23', rpe: 7.5 }, undefined],
    ['set_effort', { date: '2026-12-23', exerciseId: 0, rpe: 7 }, undefined],
    ['add_plan_entry', { planId: 3, weekday: 3, exerciseId: 4, sets: 3, reps: '12' }, undefined],
    ['add_plan_entry', { weekday: 3, exerciseId: 4, sets: '3', reps: '12' }, undefined],
    ['add_plan_entry', { planId: 3, weekday: 3.5, exerciseId: 4, sets: '3', reps: '12' }, undefined],
    ['update_plan_entry', { planId: 3, entryId: 10, apart: true }, undefined],
    ['create_holiday', { startsOn: '2026-12-23', endsOn: '2026-02-30' }, undefined],
    ['keep_apart', { holidayId: 3, exerciseId: 4 }, undefined],
    ['move_step', { skillId: 'front-lever', to: 'advanced-tuck-front-lever' }, 'Give either from or weekdays.'],
    ['move_step', { skillId: 'front-lever', to: 'advanced-tuck-front-lever', from: 'tuck-front-lever', weekdays: [1] }, 'Give either from or weekdays.'],
    ['move_step', { skillId: 'front-lever', to: 'advanced-tuck-front-lever', weekdays: [8] }, undefined],
    ['create_exercise', { name: 'Nordic curls', track: 'amount' }, undefined],
    ['create_exercise', { name: '   ' }, undefined],
    ['create_exercise', { name: 'Dips', equipment: ['trampoline'] }, undefined],
    ['copy_exercise', { exerciseId: 4 }, undefined],
    ['get_week', { date: '2026-W52' }, undefined],
  ] as const) {
    const result = await client.callTool({ name, arguments: args })
    expect(result.isError, `${name} ${JSON.stringify(args)}`).toBe(true)
    // Refused for its arguments (not as a tool that is none).
    expect(text(result), `${name} ${JSON.stringify(args)}`).toMatch(`MCP error -32602: Input validation error: Invalid arguments for tool ${name}: `)
    if (message) expect(text(result)).toBe(`MCP error -32602: Input validation error: Invalid arguments for tool ${name}: ${message}`)
  }
  expect(sent).toEqual([])
})

test('a tool answers with what the server answered; a deletion says what happened', async () => {
  const { fetch } = fakeFetch(({ method, url }) =>
    url.endsWith('/api/diary/3') || (method === 'DELETE' && url.endsWith('/121'))
      ? { status: 204 }
      : method === 'DELETE'
        ? { body: { archived: true } }
        : { body: food },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  expect(JSON.parse(text(await client.callTool({ name: 'get_food', arguments: { id: 122 } })))).toEqual(food)
  expect(JSON.parse(text(await client.callTool({ name: 'archive_food', arguments: { id: 122 } })))).toEqual({ archived: true })
  expect(JSON.parse(text(await client.callTool({ name: 'archive_food', arguments: { id: 121 } })))).toEqual({ deleted: true })
  expect(JSON.parse(text(await client.callTool({ name: 'delete_entry', arguments: { id: 3 } })))).toEqual({ deleted: true })
})

test('a refusal of the server is a tool error with its status and message', async () => {
  const { fetch } = fakeFetch(({ url }) =>
    url.endsWith('/api/recipes')
      ? { status: 400, body: { error: 'Add at least one ingredient.' } }
      : url.endsWith('/api/me') // the start's
        ? undefined
        : { status: 502, text: '<html>Bad Gateway</html>' },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const refused = await client.callTool({ name: 'create_recipe', arguments: { name: 'Nothing', ingredients: [] } })
  expect(refused.isError).toBe(true)
  expect(text(refused)).toBe('Pumpernickel answered 400: Add at least one ingredient.')
  const proxy = await client.callTool({ name: 'get_day', arguments: { date: '2026-12-20' } })
  expect(proxy.isError).toBe(true)
  expect(text(proxy)).toBe('Pumpernickel answered 502: <html>Bad Gateway</html>')
})

test('an answer that is not JSON (another server, a proxy’s page) is a tool error that shows it', async () => {
  const { fetch } = fakeFetch(({ url }) => (url.endsWith('/api/me/token') ? undefined : { text: '<!doctype html><title>Pumpernickel</title>' }))
  const client = await connect({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, fetch)
  const result = await client.callTool({ name: 'whoami', arguments: {} })
  expect(result.isError).toBe(true)
  expect(text(result)).toBe('Pumpernickel answered 200, but not with JSON: <!doctype html><title>Pumpernickel</title>')
})

test('a server that cannot be reached is a tool error that says so', async () => {
  let started = false // the start's GET /api/me is answered; then the server is gone
  const fetch = (async () => {
    if (!started) {
      started = true
      return Response.json({})
    }
    throw new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED 100.64.0.1:3003') })
  }) as typeof globalThis.fetch
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const result = await client.callTool({ name: 'whoami', arguments: {} })
  expect(result.isError).toBe(true)
  expect(text(result)).toBe(`Could not reach Pumpernickel at ${base}: connect ECONNREFUSED 100.64.0.1:3003`)
})

test('arguments a route cannot take are refused before anything is sent', async () => {
  const { sent, fetch } = fakeFetch()
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0 // the start's GET /api/me
  for (const [name, args] of [
    ['get_day', { date: '20.12.2026' }],
    ['get_day', { date: '2026-12-20/../../me' }],
    ['get_day', { date: '2026-02-30' }],
    ['log_food', { date: '2026-13-01', meal: 'breakfast', foodId: 7, amount: 100 }],
    ['get_food', { id: '121/../122' }],
    ['log_food', { date: '2026-12-20', meal: 'brunch', foodId: 7, amount: 100 }],
    ['create_food', { name: 'Typo', unit: 'g', nutrients: { kcal: 100 }, food_id: 3 }],
  ] as const) {
    const result = await client.callTool({ name, arguments: args })
    expect(result.isError, `${name} ${JSON.stringify(args)}`).toBe(true)
  }
  expect(sent).toEqual([])
})

test('what a route would take as something other than asked is refused before anything is sent, saying what to give', async () => {
  const { sent, fetch } = fakeFetch()
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  sent.length = 0 // the start's GET /api/me
  const day = { date: '2026-12-20', meal: 'breakfast' }
  const both = 'Give foodId or refId, not both.'
  const amountOrPortion = 'Give amount, or portionName (and portionCount), not both.'
  const countOf = 'portionCount counts portions of portionName: give portionName with it.'
  // [tool, arguments, the message]: refId wins over foodId; a portion over amount; portionCount without portionName
  // is ignored (a changed entry with only it stays as it was).
  for (const [name, args, message] of [
    ['update_entry', { id: 3, portionCount: 2 }, countOf],
    ['update_entry', { id: 3, amount: 150, portionCount: 2 }, countOf],
    ['update_entry', { id: 3, amount: 150, portionName: 'Scheibe' }, amountOrPortion],
    ['log_food', { ...day, foodId: 7, refId: 'bls:C133000', amount: 100 }, both],
    ['log_food', { ...day, foodId: 7, amount: 100, portionName: 'Portion' }, amountOrPortion],
    ['log_food', { ...day, foodId: 7, amount: 100, portionCount: 2 }, countOf],
    ['create_recipe', { name: 'Brei', ingredients: [{ foodId: 7, refId: 'bls:C133000', amount: 20 }] }, `${both} at ingredients[0]`],
    [
      'create_recipe',
      {
        name: 'Brei',
        ingredients: [
          { foodId: 7, amount: 20 },
          { foodId: 8, amount: 20, portionName: 'Scheibe' },
        ],
      },
      `${amountOrPortion} at ingredients[1]`,
    ],
    ['update_recipe', { id: 9, ingredients: [{ foodId: 7, amount: 20, portionCount: 2 }] }, `${countOf} at ingredients[0]`],
  ] as const) {
    const result = await client.callTool({ name, arguments: args })
    expect(result.isError, `${name} ${JSON.stringify(args)}`).toBe(true)
    expect(text(result)).toBe(`MCP error -32602: Input validation error: Invalid arguments for tool ${name}: ${message}`)
  }
  expect(sent).toEqual([])
})

test('a redirect is not followed: a tool error names where to, and the start says so instead of a refused token', async () => {
  // fetch, unless told not to, follows a redirect: a POST becomes a GET without its body, and Authorization goes only
  // to the same origin. The server at the new address answers a GET of a day, and 401 to a request without a token.
  const sent: Sent[] = []
  const redirecting = (redirects: (url: string) => string | undefined) =>
    (async (input: string | URL | Request, init: RequestInit = {}) => {
      const headers = Object.fromEntries(new Headers(init.headers).entries())
      sent.push({ method: init.method ?? 'GET', url: String(input), headers, body: undefined })
      const location = redirects(String(input))
      if (!location) return Response.json({ id: 't1', name: 'Claude', scope: 'write' })
      if (init.redirect === 'manual') return new Response(null, { status: 301, headers: { Location: location } })
      const to = new URL(location, String(input))
      const authorized = to.origin === new URL(String(input)).origin && headers.authorization
      return authorized ? Response.json({ date: '2026-12-20', meals: [] }) : Response.json({ error: 'Sign in first.', reason: 'token' }, { status: 401 })
    }) as typeof globalThis.fetch

  const proxy = redirecting((url) => (url.includes('/api/days/') ? url.replace('/diary', '/diary/') : undefined))
  const client = await connect({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, proxy)
  const logged = await client.callTool({ name: 'log_food', arguments: { date: '2026-12-20', meal: 'breakfast', foodId: 7, amount: 100 } })
  expect(logged.isError).toBe(true)
  expect(text(logged)).toBe(
    `Pumpernickel at ${base} redirected POST /api/days/2026-12-20/diary to ${base}/api/days/2026-12-20/diary/ (301), and the request was not ` +
      'sent there: set PUMPERNICKEL_URL to the address it redirects to.',
  )

  const https = redirecting((url) => url.replace('http://pi.test:3003', 'https://pi.test'))
  await expect(createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, https)).rejects.toThrow(
    `Could not ask ${base} what PUMPERNICKEL_TOKEN may do: Pumpernickel at ${base} redirected GET /api/me/token to https://pi.test/api/me/token ` +
      '(301), and the request was not sent there: set PUMPERNICKEL_URL to the address it redirects to (https://pi.test).',
  )
})

test('a server that does not answer within 30 s is an error that says so', async () => {
  const asked: number[] = []
  const clock = new AbortController()
  const timeout = (ms: number) => {
    asked.push(ms)
    return clock.signal
  }
  // A server that takes the request and never answers: only the signal ends the wait.
  const hanging = ((_input: string | URL | Request, init: RequestInit = {}) =>
    new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof globalThis.fetch
  const answer = createApi({ url: base, token, fetch: hanging, timeout }).get('/api/me')
  clock.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')) // 30 s later
  await expect(answer).rejects.toThrow(`Pumpernickel at ${base} did not answer GET /api/me within 30 s.`)
  expect(asked).toEqual([30_000])
})

const readers = [
  'whoami',
  'search_foods',
  'get_food',
  'list_recipes',
  'get_recipe',
  'get_day',
  'get_training_day',
  'list_exercises',
  'list_muscle_groups',
  'list_bands',
  'list_gyms',
  'list_library',
  'get_library_exercise',
  'suggest_swaps',
  'get_training_settings',
  'get_check_in',
  'list_skills',
  'get_skill',
  'get_sessions',
  'get_records',
  'list_plans',
  'get_plan',
  'list_holidays',
  'get_week',
]
const writers = [
  'update_food',
  'archive_food',
  'create_food',
  'create_recipe',
  'update_recipe',
  'log_food',
  'update_entry',
  'delete_entry',
  'log_sets',
  'log_climbs',
  'update_exercise',
  'link_exercise',
  'add_library_exercises',
  'create_gym',
  'update_gym',
  'update_training_settings',
  'skip_exercise',
  'unskip_exercise',
  'swap_exercise',
  'undo_swap',
  'set_effort',
  'set_day_note',
  'remove_extra',
  'add_plan_entry',
  'update_plan_entry',
  'delete_plan_entry',
  'order_plan_day',
  'create_holiday',
  'update_holiday',
  'delete_holiday',
  'keep_apart',
  'follow_skill',
  'move_step',
  'create_exercise',
  'copy_exercise',
]

test('a read token gets only the reading tools; a write token, and no token, every tool', async () => {
  const toolsFor = async (scope: string | null) => {
    const { sent, fetch } = fakeFetch(({ url }) => (url.endsWith('/api/me/token') ? { body: { id: 't1', name: 'Claude', scope } } : undefined))
    const client = await connect({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: scope === null ? undefined : token }, fetch)
    const { tools } = await client.listTools()
    return { names: tools.map((tool) => tool.name).sort(), sent: sent.map(({ method, url }) => `${method} ${url}`) }
  }
  expect(await toolsFor('read')).toEqual({ names: [...readers].sort(), sent: [`GET ${base}/api/me/token`] })
  expect(await toolsFor('write')).toEqual({ names: [...readers, ...writers].sort(), sent: [`GET ${base}/api/me/token`] })
  expect(await toolsFor(null)).toEqual({ names: [...readers, ...writers].sort(), sent: [`GET ${base}/api/me`] })
})

test('what replaces or takes away something says so (destructiveHint): every change but an adding one and a skip', async () => {
  const { fetch } = fakeFetch(() => undefined)
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const { tools } = await client.listTools()
  const harmless = tools.filter((tool) => !tool.annotations?.readOnlyHint && tool.annotations?.destructiveHint === false).map((tool) => tool.name)
  expect(harmless.sort()).toEqual([
    'add_library_exercises',
    'add_plan_entry',
    'copy_exercise',
    'create_exercise',
    'create_food',
    'create_gym',
    'create_holiday',
    'create_recipe',
    'log_food',
    'skip_exercise',
    'swap_exercise',
  ])
})

test('without a token, a server that wants one stops the start, saying how to make one', async () => {
  const { fetch } = fakeFetch(() => ({ status: 401, body: { error: 'Sign in first.', reason: 'person' } }))
  await expect(createAdapter({ PUMPERNICKEL_URL: base }, fetch)).rejects.toThrow(
    `${base} needs an API token (GET /api/me answered 401: Sign in first.): make one with node server/cli.ts api-token <username> <read|write> <name> ` +
      'and set PUMPERNICKEL_TOKEN.',
  )
})

test('a token the server refuses stops the start, with a message that names it but never shows it', async () => {
  const { fetch } = fakeFetch(() => ({ status: 401, body: { error: 'This API token is not valid: it is wrong, revoked or expired.', reason: 'token' } }))
  const start = createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, fetch)
  await expect(start).rejects.toThrow(
    `PUMPERNICKEL_TOKEN was refused by ${base} (401: This API token is not valid: it is wrong, revoked or expired.). ` +
      'Make a new token (node server/cli.ts api-token …) and set it.',
  )
  await expect(start).rejects.not.toThrow(token)
})

test('a token a server takes none of, or one not reached, stops the start, saying why', async () => {
  const { fetch } = fakeFetch(() => ({ status: 404, body: { error: 'No API token was sent.' } }))
  await expect(createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, fetch)).rejects.toThrow(
    `${base} takes no API tokens (GET /api/me/token answered 404: No API token was sent.): it runs with AUTH=none or header, or is older. ` +
      'With AUTH=none, leave PUMPERNICKEL_TOKEN out.',
  )
  const unreachable = (async () => {
    throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND pi.test') })
  }) as typeof globalThis.fetch
  await expect(createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, unreachable)).rejects.toThrow(
    `Could not ask ${base} what PUMPERNICKEL_TOKEN may do: Could not reach Pumpernickel at ${base}: getaddrinfo ENOTFOUND pi.test`,
  )
})

test('a PUMPERNICKEL_URL that is no http or https address stops the start', async () => {
  const { sent, fetch } = fakeFetch()
  for (const url of ['pi.test:3003', 'ftp://pi.test', 'http://'])
    await expect(createAdapter({ PUMPERNICKEL_URL: url }, fetch), url).rejects.toThrow(
      `PUMPERNICKEL_URL must be the address you open Pumpernickel at, e.g. https://pumpernickel.example.com, not "${url}".`,
    )
  expect(sent).toEqual([])
})
