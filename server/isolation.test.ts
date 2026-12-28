// Isolation between people, through every route of the app (on SQLite: who a request is for is the same on every
// database), two people, A and B, each with a full set of data made through the API (every table of someone's data), each signed in with a password on a device of
// their own (POST /api/auth/login: every request goes through the device cookie and its session). Acting as B:
// - every GET answers byte for byte what it answers when B is the only person (B's rows are made first, so their ids
//   are the same in both), and nothing of A's is in it (A's names all start with "Ann");
// - every route given an id of A's (in its path or its body) answers as for an id no row has (the same request where
//   B is alone, and that id is no row's), and A's data is as it was (A's export and A's answers);
// - B's writes under keys A uses too (the same date, name, barcode, meal, setting, idempotency key) work as where B is
//   alone (answers alike but for the ids of new rows), and leave A's rows alone.
// And deleting A takes every row of A's with it, in every table, and nothing of B's (on every database).
// The routes are read from the app itself: one that is in none of the lists below (or exempt, with the reason) fails.
import type { Express } from 'express'
import request from 'supertest'
import { createApp } from './app.ts'
import { hashPassword } from './auth/passwords.ts'
import { authSettings } from './auth/settings.ts'
import { startUser } from './start.ts'
import { ontFixtureZip } from './import-ont/fixture-zip.ts'
import { ownedEntities } from './entities.ts'
import { sqliteOrm, type Orm } from './platform/orm.ts'
import { userEm } from './platform/owner.ts'
import { expectStatus } from './testing/requests.ts'
import { describeDatabases, type TestDatabase, testDatabases } from './testing/test-databases.ts'
import { ReminderSent } from './reminders/entities.ts'
import { SupplementSlotReminderSent } from './supplements/entities.ts'
import { createUser, User } from './platform/users.ts'

type Method = 'get' | 'put' | 'post' | 'delete'
/** A request: method, path (with its query), body; zip: the ONT export as the body; status: its refusal (none: 2xx). */
type Call = { method: Method; path: string; body?: unknown; key?: string; zip?: boolean; status?: number }

const call = (method: Method, path: string, body?: unknown, key?: string): Call => ({ method, path, body, key })

/** c, answered with status: a refusal the test means (two worlds that refuse alike for another reason prove nothing). */
const refused = (status: number, c: Call): Call => ({ ...c, status })

/** The ids of one person's rows, as their seed made them. */
type Ids = Awaited<ReturnType<typeof seed>>

/** A client of the app acting as one person: their device, signed in (its Cookie header). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the parsed JSON of any route, as supertest gives it
type Client = (c: Call) => Promise<{ status: number; text: string; body: any; type: string; disposition: string }>

function client(app: Express, headers: Record<string, string>): Client {
  return async ({ method, path, body, key, zip }) => {
    let r = request(app)[method](path).set(headers)
    if (key) r = r.set('Idempotency-Key', key)
    if (zip) r = r.set('Content-Type', 'application/zip')
    if (zip || (method !== 'get' && body === undefined)) r = r.set('X-Pumpernickel', '1') // (not JSON: auth/csrf.ts)
    const answer = zip ? await r.send(ontFixtureZip()) : body === undefined ? await r : await r.send(body as object)
    return {
      status: answer.status,
      text: answer.text,
      body: answer.body,
      type: String(answer.headers['content-type'] ?? ''),
      disposition: String(answer.headers['content-disposition'] ?? ''),
    }
  }
}

/** A call as the failure of a test names it: method, path, body. */
const label = (c: Call) => `${c.method.toUpperCase()} ${c.path}${c.body === undefined ? '' : ` ${JSON.stringify(c.body).slice(0, 200)}`}`

/** An answer as text: status, content type and disposition, body. */
const shown = (c: Call, a: Awaited<ReturnType<Client>>) => `${c.method.toUpperCase()} ${c.path} -> ${a.status} [${a.type}; ${a.disposition}] ${a.text}`

/**
 * A full set of data of one person, through the API: every table of someone's data gets rows. who's names start
 * with "Ann" (A) or "Bea" (B); numbers differ by n. Keys both use: the same dates, the standard muscle groups, a
 * barcode, the ONT import (its keys in imported_items), an idempotency key.
 */
async function seed(as: Client, who: 'A' | 'B') {
  const M = who === 'A' ? 'Ann' : 'Bea'
  const n = who === 'A' ? 13 : 0
  async function ok(c: Call) {
    const answer = await as(c)
    expectStatus(label(c), answer)
    return answer.body
  }
  const day = (offset: number) => new Date(Date.UTC(2026, 9, 29 + offset)).toISOString().slice(0, 10) // from 2026-10-29

  await ok(
    call('put', '/api/settings', {
      units: who === 'A' ? 'imperial' : 'metric',
      language: who === 'A' ? 'de-DE' : 'en-US',
      theme: who === 'A' ? 'rye-field' : 'pumpernickel',
      equipment: who === 'A' ? ['pull-up-bar', 'cable'] : ['bands'],
    }),
  )
  await ok(call('put', '/api/setup', { uses: { training: true, nutrition: true }, done: true }))
  await ok(call('post', '/api/setup/starter', { groups: true })) // the standard groups: the same names for both

  // Training
  const back = (await ok(call('post', '/api/groups', { name: `${M} Back` }))).id
  const legs = (await ok(call('post', '/api/groups', { name: `${M} Legs` }))).id
  const pull = (await ok(call('post', '/api/exercises', { name: `${M} Pull-ups`, groupIds: [back] }))).id
  const squat = (await ok(call('post', '/api/exercises', { name: `${M} Squat`, groupIds: [legs, back] }))).id
  const full = { name: `${M} Pull-ups`, groupIds: [back], measure: 'reps', track: 'weighted', archived: false }
  await ok(
    call('put', `/api/exercises/${pull}`, {
      ...full,
      easier: `${M} negatives`,
      setting: { name: `${M} band`, unit: 'kg', harder: 'less' },
      equipment: who === 'A' ? ['trap-bar'] : ['rings'],
    }),
  )
  const copy = (await ok(call('post', `/api/exercises/${squat}/copy`, { name: `${M} Front squat` }))).id
  await ok(call('put', `/api/training-activities/${pull}`, { activityCode: '02022', minutesPerSet: 3.5 }))
  const [plan] = await ok(call('get', '/api/plans'))
  const entry = (await ok(call('post', '/api/plan', { weekday: 1, exerciseId: pull, sets: '3', reps: '5', notes: `${M} slow`, optional: false }))).id
  const other = (await ok(call('post', '/api/plan', { weekday: 1, exerciseId: squat, sets: '4', reps: '8', notes: '', optional: true }))).id
  await ok(call('post', '/api/plan', { weekday: 3, exerciseId: copy, sets: '2', reps: '10', notes: '', optional: false }))
  await ok(call('put', `/api/plans/${plan.id}/days/1/order`, { entryIds: [other, entry] }))
  const plan2 = (await ok(call('post', '/api/plans', { startsOn: '2026-12-14', note: `${M} next block` }))).id
  const holiday = (
    await ok(
      call('post', '/api/holidays', {
        startsOn: '2026-12-21',
        endsOn: '2027-01-03',
        note: `${M} trip`,
        equipment: who === 'A' ? ['kettlebell'] : ['hangboard'],
      }),
    )
  ).id
  await ok(call('post', '/api/plan', { weekday: 3, exerciseId: copy, sets: '3', reps: '12', notes: '', optional: false, planId: holiday }))
  await ok(call('put', `/api/holidays/${holiday}/apart/${copy}`))
  for (const [date, kg] of [
    ['2026-11-30', 10],
    ['2026-12-07', 12.5],
  ] as const) {
    await ok(call('put', `/api/days/${date}/exercises/${pull}`, { setsDone: 2 }))
    await ok(call('put', `/api/days/${date}/exercises/${pull}/sets/1`, { reps: 5, weightKg: kg + n }))
    await ok(call('put', `/api/days/${date}/exercises/${pull}/sets/2`, { reps: 4, weightKg: kg + n, easierReps: 2 }))
  }
  await ok(call('put', `/api/days/2026-12-07/exercises/${copy}`, { setsDone: 1 })) // an extra
  await ok(call('put', `/api/days/2026-11-30/exercises/${squat}/skip`))
  await ok(call('put', `/api/days/2026-11-30/exercises/${squat}/instead/${copy}`)) // a swap
  await ok(call('put', '/api/days/2026-11-30/note', { note: `${M} felt strong` }))
  await ok(call('put', '/api/days/2026-11-30/efforts/0', { rpe: 7 }))
  await ok(call('put', `/api/days/2026-12-07/exercises/${pull}/setting`, { value: 30 + n, before: 40 + n })) // a level-up
  await ok(call('put', `/api/exercises/${pull}/library`, { libraryId: 'pull-up' })) // a need of the skill followed
  await ok(call('put', `/api/skills/${who === 'A' ? 'front-lever' : 'wall-handstand'}/followed`))
  const milestone = (await ok(call('post', '/api/milestones', { date: '2026-12-01', exerciseId: pull, reps: 1, weightKg: 30 + n, note: `${M} max` }))).id
  await ok(call('post', '/api/milestones', { date: '2026-11-01', note: `${M} first climb` }))
  const band = (await ok(call('post', '/api/bands', { name: `${M} Red`, colour: 'red', minKg: 7 + n, maxKg: 16 + n, owned: 2 }))).id
  const blue = (await ok(call('post', '/api/bands', { name: `${M} Blue`, colour: 'blue', minKg: 11, maxKg: 23, owned: 1 }))).id
  await ok(call('put', `/api/bands/${blue}`, { name: `${M} Blue`, colour: 'blue', minKg: 11, maxKg: 23, owned: 1, archived: true }))
  const gym = await ok(
    call('post', '/api/gyms', {
      name: `${M} hall`,
      colours: [
        { name: `${M} yellow`, swatch: 'yellow' },
        { name: `${M} blue`, swatch: 'blue' },
      ],
    }),
  )
  await ok(call('put', `/api/days/2026-12-07/exercises/${copy}/sets/1`, { reps: 8 + n, bands: [blue, band, band] }))
  await ok(call('put', `/api/days/2026-12-07/exercises/${pull}/climbs/${gym.colours[1].id}`, { flashes: 1 + n, sends: 2, tries: 3 }))
  await ok(call('put', '/api/days/2026-11-30/training-minutes/02054', { minutes: 25 + n }))

  // Body
  const person = {
    sex: who === 'A' ? 'female' : 'male',
    birthDate: '1990-01-01',
    heightCm: 170 + n,
    pal: 1.5,
    goal: 'cut',
    goalMode: 'rate',
    ratePct: 0.5,
    goalWeightKg: 60 + n,
  }
  await ok(call('put', '/api/profile', { validFrom: '2026-10-01', ...person }))
  await ok(call('put', '/api/profile', { validFrom: '2026-11-20', ...person, pal: 1.6 }))
  for (let i = 0; i < 39; i++) await ok(call('put', `/api/weights/${day(i)}`, { kg: Math.round((70 + n - i * 0.05 + (i % 3) * 0.2) * 100) / 100 }))
  await ok(call('put', '/api/weights/2026-12-07', { kg: 69 + n }, 'weigh-in-1')) // the same idempotency key for both
  if (who === 'A') await ok(call('put', '/api/weights/2026-12-08', { kg: 82 }, 'Ann-key')) // one of A's alone
  await ok(call('put', '/api/waist/2026-11-02', { cm: 80 + n, neckCm: 35 }))
  await ok(call('put', '/api/waist/2026-11-23', { cm: 79 + n }))
  const activity = (await ok(call('post', '/api/days/2026-11-10/activities', { code: '17200', minutes: 45, note: `${M} walk` }))).id
  await ok(call('post', '/api/days/2026-12-01/activities', { code: '01015', minutes: 30 + n }))
  await ok(call('post', '/api/adaptive-tdee/2026-12-07/formula'))

  // Food
  const barcodes = ['4056489000000', who === 'A' ? '11112222' : '33334444']
  const skyr = (
    await ok(
      call('post', '/api/your-foods', {
        name: `${M} Skyr`,
        brand: `${M} Dairy`,
        unit: 'g',
        nutrients: { kcal: 63 + n, protein: 11, carbs: 4, fat: 0.2 },
        portions: [{ name: `${M} cup`, amount: 150 }],
        barcodes,
      }),
    )
  ).foodId
  const oats = (
    await ok(
      call('post', '/api/your-foods', {
        name: `${M} Oats`,
        unit: 'g',
        nutrients: { kcal: 370 + n, protein: 13, carbs: 59, fat: 7 },
        portions: [{ name: 'Tasse', amount: 80 }],
      }),
    )
  ).foodId
  const spare = (await ok(call('post', '/api/your-foods', { name: `${M} Spare`, unit: 'ml', nutrients: { kcal: 40 + n }, favourite: true }))).foodId
  const recipe = (
    await ok(
      call('post', '/api/recipes', {
        name: `${M} Porridge`,
        servings: 2,
        ingredients: [
          { foodId: oats, amount: 80 },
          { foodId: skyr, portionName: `${M} cup`, portionCount: 1 },
        ],
      }),
    )
  ).foodId
  const combo = (
    await ok(
      call('post', '/api/combos', {
        name: `${M} Breakfast`,
        favourite: true,
        items: [
          { foodId: skyr, amount: 150 },
          { foodId: oats, amount: 60 + n },
        ],
      }),
    )
  ).id
  const entries: number[] = []
  for (const date of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    entries.push((await ok(call('post', `/api/days/${date}/diary`, { meal: 'breakfast', foodId: oats, amount: 60 + n }))).id)
    await ok(call('post', `/api/days/${date}/diary`, { meal: 'lunch', foodId: skyr, portionName: `${M} cup`, portionCount: 2 }))
  }
  const quick = (await ok(call('post', '/api/days/2026-12-04/diary', { meal: 'snacks', quick: { name: `${M} cake`, nutrients: { kcal: 300 + n } } }))).id
  await ok(call('put', `/api/diary/${quick}`, { name: `${M} cheesecake` }))
  await ok(call('post', '/api/days/2026-12-04/diary/combo', { comboId: combo, meal: 'breakfast' }))
  await ok(call('post', '/api/days/2026-12-05/diary', { meal: 'dinner', foodId: recipe, portionName: 'Portion' }))
  await ok(call('post', '/api/days/2026-12-06/diary/copy', { from: '2026-12-01' }))
  await ok(call('put', '/api/days/2026-12-01/status', { complete: true }))
  // The 28 days to 2026-12-06 logged and complete, for an adaptive estimate (sameKeys accepts it on 2026-12-07).
  for (let i = 11; i < 39; i++) {
    if (day(i) < '2026-12-01')
      await ok(call('post', `/api/days/${day(i)}/diary`, { meal: 'dinner', quick: { name: `${M} dinner`, nutrients: { kcal: 2400 + n } } }))
    await ok(call('put', `/api/days/${day(i)}/status`, { complete: true }))
  }
  await ok(call('put', '/api/meals', [{ key: 'breakfast', name: `${M} morning` }]))
  await ok(call('post', '/api/combos', { name: `${M} Lunch`, from: { date: '2026-12-01', meal: 'lunch' } }))
  await ok({ method: 'post', path: '/api/import/ont?markComplete=1', zip: true }) // imported_items: the same keys for both

  // Supplements, reminders
  const creatine = (await ok(call('post', '/api/supplements', { name: `${M} Creatine`, dose: 5, unit: 'g', waterKg: 1 }, 'supplement-1'))).id
  const omega = (await ok(call('post', '/api/supplements', { name: `${M} Omega-3`, dose: 2, unit: 'capsule', step: 1, slot: 'lunch' }))).id
  await ok(call('put', '/api/supplements/slots/lunch', { remindBy: '14:00' }))
  for (let d = 1; d <= 7; d++) await ok(call('put', `/api/supplements/${creatine}/intake/2026-12-0${d}`, d < 3 ? { amount: 20 } : {}))
  await ok(call('post', `/api/supplements/${omega}/period`, { from: '2026-11-20', to: '2026-11-30', amount: 1 }))
  await ok(call('put', '/api/reminders', { enabled: true, serverUrl: 'http://ntfy.test', topic: `${M}-topic`, weighInBy: '09:00' }))

  return {
    who,
    groups: [back, legs],
    exercises: [pull, squat, copy],
    plans: [plan.id, plan2],
    holiday,
    entries: [entry, other],
    milestone,
    band,
    gym: gym.id,
    gymColours: gym.colours.map((colour: { id: number }) => colour.id) as number[],
    activity,
    foods: [skyr, oats, spare],
    recipe,
    combo,
    diary: entries,
    supplements: [creatine, omega],
    barcodes,
  }
}

/** Every GET of the app, for the person with ids; afterSameKeys: B has a food with A's barcode by then (sameKeys). */
function reads(ids: Ids, afterSameKeys = false): Call[] {
  const [pull] = ids.exercises
  const [skyr] = ids.foods
  const [creatine, omega] = ids.supplements
  const paths = [
    '/api/health',
    '/api/settings',
    '/api/setup',
    '/api/groups',
    '/api/exercises',
    `/api/exercises/${pull}/sessions`,
    '/api/plans',
    '/api/plan',
    `/api/plan?plan=${ids.plans[1]}`,
    '/api/holidays',
    `/api/plan?plan=${ids.holiday}`,
    '/api/days/2026-11-30',
    '/api/days/2026-12-07',
    '/api/days/2026-12-23', // on holiday
    '/api/weeks/2026-12-07',
    '/api/weeks/2026-12-07?from=2026-12-09',
    '/api/history/2026-12-07?weeks=8',
    '/api/milestones',
    '/api/records',
    '/api/skills',
    '/api/skills/front-lever',
    '/api/skills/front-lever/step?to=tuck-front-lever',
    '/api/bands',
    '/api/gyms',
    '/api/climbs',
    '/api/export.csv',
    '/api/profile',
    '/api/profile?date=2026-11-15',
    '/api/profile/versions',
    '/api/profile/defaults',
    '/api/weights?from=2026-10-01&to=2026-12-31',
    '/api/weight/2026-11-14',
    '/api/waist',
    '/api/waist/2026-11-12',
    '/api/activities/search?q=yoga',
    '/api/days/2026-11-10/activities',
    '/api/days/2026-11-30/activities',
    '/api/days/2026-12-07/activities',
    '/api/training-activities',
    '/api/energy/2026-12-01',
    '/api/energy/2026-12-07',
    '/api/adaptive-tdee/2026-12-07',
    '/api/nutrition-history?from=2026-11-01&to=2026-12-07',
    '/api/nutrition-history?from=2025-12-08&to=2026-12-07',
    '/api/check-in/2026-12-07',
    '/api/foods/country',
    '/api/foods/status',
    '/api/foods/import',
    '/api/foods/search?q=skyr',
    '/api/foods/search?q=skyr&meal=breakfast&date=2026-12-07',
    '/api/foods/search?q=ann',
    ['/api/foods/ref/off:8001', 404], // (no foods.db here)
    `/api/foods/barcode/${ids.barcodes[0]}`,
    `/api/foods/barcode/${ids.barcodes[1]}`,
    ids.who === 'A' || afterSameKeys ? '/api/foods/barcode/11112222' : ['/api/foods/barcode/11112222', 404], // A's own barcode
    '/api/foods/search-other?q=skyr',
    '/api/your-foods',
    '/api/your-foods?archived=1',
    '/api/your-foods?q=ann',
    `/api/your-foods/${skyr}`,
    '/api/recipes',
    `/api/recipes/${ids.recipe}`,
    '/api/combos',
    '/api/combos?q=ann',
    '/api/combos/suggestions?meal=breakfast&date=2026-12-07',
    `/api/combos/${ids.combo}`,
    '/api/meals',
    '/api/days/2026-12-01/diary',
    '/api/days/2026-12-06/diary',
    '/api/days/2026-10-05/diary', // the ONT import's
    '/api/days/2026-12-01/status',
    '/api/days/2026-12-03/status',
    '/api/diary/suggestions?meal=breakfast&date=2026-12-07',
    '/api/diary/suggestions?meal=lunch&date=2026-12-07',
    '/api/export-diary.csv',
    '/api/supplements',
    '/api/supplements?archived=1',
    '/api/supplements/slots', // the times named as the person's meals
    '/api/supplements/day/2026-12-02',
    `/api/supplements/${creatine}/intake?from=2026-11-01&to=2026-12-07`,
    `/api/supplements/${omega}/intake?from=2026-11-01&to=2026-12-07`,
    '/api/reminders',
    '/api/export.json',
  ] satisfies (string | [string, number])[]
  return paths.map((read) => (typeof read === 'string' ? call('get', read) : refused(read[1], call('get', read[0]))))
}

/**
 * As B, A's ids (a) in every path and body that takes one; b: B's own (for the routes that change one of B's rows to
 * name one of A's). Those that may make a row of B's (and so take an id) come last, so the ids B's rows get meanwhile
 * are the same in both worlds.
 */
function foreignIds(a: Ids, b: Ids): Call[] {
  const [aPull, aSquat] = a.exercises
  const [aSkyr, aOats] = a.foods
  const [aCreatine] = a.supplements
  const [bPull] = b.exercises
  const [bSkyr] = b.foods
  const date = '2026-12-07'
  const full = { name: 'Bea renamed', groupIds: [b.groups[0]], measure: 'reps', archived: false }
  const entry = { weekday: 1, exerciseId: aPull, sets: '3', reps: '5', notes: '', optional: false }
  return [
    // training
    call('put', `/api/groups/${a.groups[0]}`, { name: 'Bea took it' }),
    call('delete', `/api/groups/${a.groups[1]}`),
    refused(404, call('put', `/api/exercises/${aPull}`, full)),
    refused(400, call('put', `/api/exercises/${bPull}`, { ...full, groupIds: [b.groups[0], a.groups[0]] })),
    call('delete', `/api/exercises/${aSquat}`),
    refused(404, call('post', `/api/exercises/${aPull}/copy`, { name: 'Bea copy' })),
    refused(404, call('put', `/api/exercises/${aPull}/library`, { libraryId: 'pull-up' })),
    call('get', `/api/exercises/${aPull}/sessions`),
    call('put', `/api/training-activities/${aPull}`, { activityCode: '15534', minutesPerSet: 1 }),
    refused(404, call('get', `/api/plan?plan=${a.plans[0]}`)),
    refused(404, call('put', `/api/plans/${a.plans[1]}`, { note: 'Bea took it' })),
    refused(404, call('delete', `/api/plans/${a.plans[1]}`)),
    refused(404, call('put', `/api/holidays/${a.holiday}`, { startsOn: '2027-03-01', endsOn: '2027-03-07', note: 'Bea took it' })),
    refused(404, call('put', `/api/holidays/${a.holiday}/apart/${bPull}`)),
    refused(404, call('put', `/api/holidays/${b.holiday}/apart/${aPull}`)),
    refused(404, call('delete', `/api/holidays/${a.holiday}/apart/${a.exercises[2]}`)),
    refused(404, call('delete', `/api/holidays/${b.holiday}/apart/${aPull}`)),
    refused(404, call('delete', `/api/holidays/${a.holiday}`)),
    refused(404, call('put', `/api/plans/${a.plans[0]}/days/1/order`, { entryIds: a.entries })),
    refused(400, call('put', `/api/plans/${b.plans[0]}/days/1/order`, { entryIds: [...b.entries, a.entries[0]] })),
    refused(404, call('post', '/api/plan', { ...entry, planId: a.plans[0] })),
    refused(400, call('post', '/api/plan', entry)),
    refused(404, call('put', `/api/plan/${a.entries[0]}`, { ...entry, exerciseId: bPull })),
    refused(400, call('put', `/api/plan/${b.entries[0]}`, entry)),
    call('delete', `/api/plan/${a.entries[1]}`),
    refused(400, call('put', `/api/days/${date}/exercises/${aPull}`, { setsDone: 3 })),
    call('put', `/api/days/${date}/exercises/${aPull}/sets/1`, { reps: 9 }),
    refused(400, call('put', `/api/days/${date}/exercises/${bPull}/sets/1`, { reps: 9, bands: [a.band] })),
    refused(404, call('put', `/api/days/${date}/exercises/${aPull}/climbs/${b.gymColours[0]}`, { flashes: 1, sends: 0, tries: 0 })),
    refused(404, call('put', `/api/days/${date}/exercises/${bPull}/climbs/${a.gymColours[0]}`, { flashes: 1, sends: 0, tries: 0 })),
    refused(400, call('put', `/api/days/${date}/exercises/${aPull}/skip`)),
    call('delete', `/api/days/2026-11-30/exercises/${aSquat}/skip`),
    refused(400, call('put', `/api/days/${date}/exercises/${aPull}/instead/${bPull}`)),
    refused(400, call('put', `/api/days/${date}/exercises/${bPull}/instead/${aPull}`)),
    call('delete', `/api/days/2026-11-30/exercises/${aSquat}/instead/${a.exercises[2]}`),
    refused(400, call('put', `/api/days/${date}/efforts/${aPull}`, { rpe: 3 })),
    call('delete', `/api/days/${date}/efforts/${aPull}`),
    refused(404, call('put', `/api/days/${date}/exercises/${aPull}/setting`, { value: 5 })),
    call('delete', `/api/days/${date}/exercises/${aPull}`),
    refused(400, call('put', `/api/days/${date}/extras/${aPull}`)),
    call('delete', `/api/days/${date}/extras/${aPull}`), // (hers has sets, which would be a 400: not a word of it)
    refused(400, call('post', '/api/milestones', { date, exerciseId: aPull, reps: 1, note: 'Bea' })),
    refused(404, call('put', `/api/milestones/${a.milestone}`, { date, note: 'Bea took it' })),
    refused(400, call('put', `/api/milestones/${b.milestone}`, { date, exerciseId: aPull, reps: 1 })),
    call('delete', `/api/milestones/${a.milestone}`),
    refused(404, call('put', `/api/bands/${a.band}`, { name: 'Bea took it', colour: 'blue', minKg: 5, maxKg: 10, owned: 1, archived: true })),
    refused(
      404,
      call('put', `/api/gyms/${a.gym}`, { name: 'Bea took it', archived: true, colours: [{ id: a.gymColours[0], name: 'x', swatch: 'red', archived: true }] }),
    ),
    refused(
      409,
      call('put', `/api/gyms/${b.gym}`, {
        name: 'Bea hall',
        archived: false,
        colours: [...b.gymColours, a.gymColours[0]].map((id) => ({ id, name: `Bea ${id}`, swatch: 'red', archived: false })),
      }),
    ),
    call('delete', `/api/activities/${a.activity}`),
    // food
    refused(404, call('get', `/api/your-foods/${aSkyr}`)),
    refused(404, call('put', `/api/your-foods/${aSkyr}`, { favourite: true })),
    call('delete', `/api/your-foods/${a.foods[2]}`),
    refused(404, call('post', `/api/days/${date}/diary`, { meal: 'lunch', foodId: aSkyr, amount: 100 })),
    refused(404, call('put', `/api/diary/${a.diary[0]}`, { amount: 1 })),
    call('delete', `/api/diary/${a.diary[1]}`),
    refused(404, call('get', `/api/recipes/${a.recipe}`)),
    refused(404, call('put', `/api/recipes/${a.recipe}`, { name: 'Bea took it' })),
    refused(400, call('post', '/api/recipes', { name: 'Bea soup', ingredients: [{ foodId: aOats, amount: 100 }] })),
    refused(400, call('put', `/api/recipes/${b.recipe}`, { ingredients: [{ foodId: aOats, amount: 100 }] })),
    refused(404, call('get', `/api/combos/${a.combo}`)),
    refused(404, call('put', `/api/combos/${a.combo}`, { favourite: false })),
    call('delete', `/api/combos/${a.combo}`),
    refused(400, call('post', '/api/combos', { name: 'Bea combo', items: [{ foodId: aSkyr, amount: 100 }] })),
    refused(
      400,
      call('put', `/api/combos/${b.combo}`, {
        items: [
          { foodId: bSkyr, amount: 10 },
          { foodId: aSkyr, amount: 100 },
        ],
      }),
    ),
    refused(404, call('post', `/api/days/${date}/diary/combo`, { comboId: a.combo, meal: 'lunch' })),
    refused(400, call('post', `/api/days/${date}/diary/combo`, { comboId: b.combo, meal: 'lunch', items: [{ foodId: aSkyr, amount: 100 }] })),
    // supplements
    refused(404, call('put', `/api/supplements/${aCreatine}`, { name: 'Bea took it' })),
    refused(404, call('delete', `/api/supplements/${a.supplements[1]}`)),
    refused(404, call('put', `/api/supplements/${aCreatine}/intake/${date}`, { amount: 3 })),
    call('delete', `/api/supplements/${aCreatine}/intake/2026-12-01`),
    refused(404, call('post', `/api/supplements/${aCreatine}/period`, { from: '2026-11-01', to: '2026-11-05', amount: null })),
    refused(404, call('get', `/api/supplements/${aCreatine}/intake`)),
    // last: these may add a row of B's (the exercise is made before its groups are refused)
    refused(400, call('post', '/api/exercises', { name: 'Bea new', groupIds: [a.groups[0]] })),
  ]
}

/** As B, writes under keys A uses too: A's dates, names, barcode, meal name, setting values, idempotency key. */
function sameKeys(a: Ids, b: Ids): Call[] {
  const date = '2026-12-07'
  return [
    call('put', '/api/settings', { units: 'imperial', theme: 'rye-field' }),
    call('put', '/api/setup', { uses: { training: true, nutrition: false } }),
    call('post', '/api/setup/starter', { groups: true }),
    call('post', '/api/groups', { name: 'Ann Back' }),
    call('post', '/api/exercises', { name: 'Ann Pull-ups', groupIds: [b.groups[0]] }),
    call('post', `/api/exercises/${b.exercises[0]}/copy`, { name: 'Ann Squat' }),
    call('post', '/api/plans', { startsOn: '2026-12-21', note: 'Ann next block' }),
    call('put', `/api/plans/${b.plans[1]}`, { note: 'Ann next block' }),
    call('post', '/api/holidays', { startsOn: '2027-02-01', endsOn: '2027-02-07', note: 'Ann ski' }),
    call('put', `/api/holidays/${b.holiday}/apart/${b.exercises[2]}`), // B's own, kept apart already
    call('put', `/api/days/2026-11-30/exercises/${b.exercises[1]}`, { setsDone: 1 }),
    call('put', `/api/days/2026-12-07/exercises/${b.exercises[0]}/climbs/${b.gymColours[1]}`, { flashes: 0, sends: 1, tries: 0 }),
    call('put', '/api/days/2026-11-30/note', { note: 'Ann felt strong' }),
    call('put', '/api/days/2026-11-30/efforts/0', { rpe: 9 }),
    call('put', '/api/days/2026-11-30/training-minutes/02054', { minutes: 38 }),
    call('delete', '/api/days/2026-11-30/training-minutes/02054'),
    call('post', '/api/milestones', { date: '2026-11-01', note: 'Ann first climb' }),
    call('put', '/api/skills/front-lever/followed'), // A follows it too
    call('delete', '/api/skills/wall-handstand/followed'),
    call('post', '/api/skills/front-lever/step', { to: 'tuck-front-lever', weekdays: [1, 2] }),
    call('post', '/api/bands', { name: 'Ann Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 }),
    call('post', '/api/gyms', { name: 'Ann hall', colours: [{ name: 'Ann yellow', swatch: 'yellow' }] }),
    call('put', `/api/bands/${b.band}`, { name: 'Ann Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1, archived: false }),
    call('put', '/api/profile', { validFrom: '2026-11-20', sex: 'female', birthDate: '1990-01-01', heightCm: 183 }),
    call('post', `/api/adaptive-tdee/${date}/accept`),
    call('post', '/api/adaptive-tdee/2026-12-01/formula'),
    call('put', '/api/weights/2026-11-14', { kg: 50 }),
    call('delete', '/api/weights/2026-11-15'),
    refused(422, call('put', '/api/weights/2026-12-08', { kg: 51 }, 'weigh-in-1')), // both used it: B's own (another path)
    call('put', '/api/weights/2026-12-08', { kg: 52 }, 'Ann-key'), // only A used it: a new key for B
    call('put', '/api/waist/2026-11-02', { cm: 70 }),
    call('delete', '/api/waist/2026-11-23'),
    call('post', '/api/days/2026-11-10/activities', { code: '17200', minutes: 20, note: 'Ann walk' }),
    call('post', '/api/your-foods', { name: 'Ann Skyr', unit: 'g', nutrients: { kcal: 76 }, barcodes: ['11112222'] }),
    call('post', '/api/days/2026-12-01/diary', { meal: 'snacks', quick: { name: 'Ann cake', nutrients: { kcal: 313 } } }),
    call('post', '/api/days/2026-12-08/diary/copy', { from: '2026-12-02' }),
    call('put', '/api/days/2026-12-02/status', { complete: true }),
    call('put', '/api/meals', [
      { key: 'breakfast', name: 'Ann morning' },
      { key: 'lunch', name: 'Ann noon' },
    ]),
    call('post', '/api/supplements', { name: 'Ann Creatine', dose: 5, unit: 'g' }, 'supplement-1'), // B's replay
    call('post', '/api/supplements', { name: 'Ann Omega-3', dose: 2, unit: 'capsule' }),
    call('put', '/api/supplements/slots/lunch', { remindBy: '12:30' }), // the same time of day as A's
    call('put', '/api/reminders', { topic: 'Ann-topic' }),
    call('post', '/api/reminders/test'),
    { method: 'post', path: '/api/import/ont?diary=replace&weights=replace&activities=replace', zip: true },
  ]
}

/**
 * The routes not in the lists above, each with the reason. Their isolation is shown elsewhere (named), or they read
 * or write nothing of anyone's.
 */
const exempt: Record<string, string> = {
  'PUT /api/foods/country': "the instance's food country: admins only (admin.test.ts), nobody's data",
  'POST /api/foods/import': "starts the instance's food import (foods.db, nobody's): admins only (admin.test.ts)",
  // Signing in (auth/auth.routes.ts): the sign-in tables are nobody's data. Whose sessions each shows and ends:
  // auth/routes.test.ts ("two people", "sessions"); this suite signs A and B in through POST /api/auth/login.
  'GET /api/auth/config': 'what the sign-in page offers: nothing of anyone’s',
  'POST /api/auth/login': 'signs a person in (used by this suite for A and B; auth/routes.test.ts)',
  'POST /api/auth/logout': "ends the asking device's session (auth/routes.test.ts)",
  'GET /api/auth/setup': "the admin's setup link (auth/setup.test.ts)",
  'POST /api/auth/setup': "the admin's setup link (auth/setup.test.ts)",
  'POST /api/auth/link': 'a sign-in link from the command line (auth/link.test.ts)',
  'GET /api/auth/invite': "an admin's invite: the role it gives (auth/invite.test.ts)",
  'POST /api/auth/invite': "accepts an admin's invite: a new person with their own start (auth/invite.test.ts)",
  'GET /api/auth/reset': "an admin's reset link: whose it is (auth/invite.test.ts)",
  'POST /api/auth/reset': "uses a reset link: the person's new password (auth/invite.test.ts)",
  'GET /api/me': 'the signed-in person (auth/routes.test.ts)',
  'PUT /api/me': "the signed-in person's name shown (auth/account.test.ts)",
  'POST /api/me/delete': "deletes the signed-in person's own account, 30 days (auth/account.test.ts)",
  'GET /api/me/token': "the API token asking (a sign-in row, nobody's data); a session's request 404 (auth/api-tokens.test.ts)",
  // API tokens (auth/api-tokens.ts): sign-in rows, nobody's data (auth/api-tokens.test.ts makes, lists and revokes
  // them, and tries another person's).
  'GET /api/me/tokens': "the signed-in person's API tokens, nobody else's (auth/api-tokens.test.ts)",
  'POST /api/me/tokens': 'makes an API token for the signed-in person (auth/api-tokens.test.ts)',
  'DELETE /api/me/tokens/:id': "revokes one of the signed-in person's API tokens; another's is no such token (auth/api-tokens.test.ts)",
  'POST /api/auth/password': "the signed-in person's password; ends their other sessions (auth/routes.test.ts)",
  'GET /api/auth/sessions': "the signed-in person's sessions, nobody else's (auth/routes.test.ts)",
  'DELETE /api/auth/sessions/:id': "one of the signed-in person's sessions; another's is no such session (auth/routes.test.ts)",
  // Signing in with the OIDC provider (auth/oidc.ts): identities are sign-in rows, nobody's data (auth/oidc.test.ts
  // links, lists and unlinks them, and tries another person's).
  'POST /api/auth/oidc/start': 'begins a sign-in with the OIDC provider (auth/oidc.test.ts)',
  'GET /api/auth/oidc/callback': 'the OIDC provider sends the browser back here (auth/oidc.test.ts)',
  'GET /api/auth/identities': "the signed-in person's linked logins, nobody else's (auth/oidc.test.ts)",
  'DELETE /api/auth/identities/:id': "unlinks one of the signed-in person's logins; another's is no such login (auth/oidc.test.ts)",
  // Passkeys (auth/passkeys.ts): sign-in rows, nobody's data (auth/passkeys.test.ts adds, lists, renames and removes
  // them, and tries another person's).
  'POST /api/auth/passkeys/start': 'begins a passkey ceremony (auth/passkeys.test.ts)',
  'POST /api/auth/passkeys/finish': "a passkey ceremony's answer (auth/passkeys.test.ts)",
  'GET /api/auth/passkeys': "the signed-in person's passkeys, nobody else's (auth/passkeys.test.ts)",
  'PUT /api/auth/passkeys/:id': "renames one of the signed-in person's passkeys; another's is no such passkey (auth/passkeys.test.ts)",
  'DELETE /api/auth/passkeys/:id': "removes one of the signed-in person's passkeys; another's is no such passkey (auth/passkeys.test.ts)",
  // The account switcher (auth/switch.ts): sign-in rows and names, nobody's data (auth/switch.test.ts: the device's
  // people only, a request with the previous person's header after a switch refused and nothing written).
  'GET /api/auth/device': 'who is signed in on the asking device: names only (auth/switch.test.ts)',
  'POST /api/auth/switch': 'makes another person signed in on the asking device its active one, their PIN first (auth/switch.test.ts)',
  'PUT /api/me/pin': "the signed-in person's own PIN (auth/switch.test.ts)",
  'DELETE /api/me/pin': "removes the signed-in person's own PIN (auth/switch.test.ts)",
  // The admin's management of people (auth/people.ts): accounts and invites, nobody's data; admins only, every route
  // refused to a member (auth/people.test.ts, which walks them); an admin's own data stays their own (admin-data.test.ts).
  'GET /api/admin/users': 'the accounts (no data of anyone’s): admins only',
  'PUT /api/admin/users/:id/role': "an account's role: admins only",
  'POST /api/admin/users/:id/disable': 'disables an account: admins only',
  'POST /api/admin/users/:id/enable': 'enables an account: admins only',
  'POST /api/admin/users/:id/delete': 'deletes an account (30 days): admins only',
  'POST /api/admin/users/:id/restore': 'undoes deleting an account: admins only',
  'POST /api/admin/users/:id/reset-link': "a reset link for a person's password: admins only",
  'GET /api/admin/invites': 'the open invites: admins only',
  'POST /api/admin/invites': 'a new invite: admins only',
  'DELETE /api/admin/invites/:id': 'withdraws an invite: admins only',
}

/** Numbers that are ids of rows (id, food_id, foodId, groupIds, …) as #: for answers that show new rows. */
function withoutIds(text: string): string {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return text
  }
  const isIdKey = (key: string) => /^(id|.+_id|.+Id|.+Ids|entryIds)$/.test(key)
  const strip = (v: unknown, idKey = false): unknown => {
    if (Array.isArray(v)) return v.map((item) => strip(item, idKey))
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x, isIdKey(k))]))
    if (idKey && typeof v === 'number') return '#'
    return idKey && typeof v === 'string' ? v.replace(/\d+/g, '#') : v // "food:7"
  }
  return JSON.stringify(strip(value))
}

/** The route of the app a request goes to (the first that matches, as Express takes it): "PUT /api/plan/:id". */
function routesOf(app: Express) {
  const stack = (app as unknown as { router: { stack: { route?: { path: unknown; methods: Record<string, boolean> } }[] } }).router.stack
  return stack.flatMap((layer) =>
    layer.route
      ? [layer.route.path].flat().flatMap((path) =>
          Object.keys(layer.route!.methods).map((method) => ({
            name: `${method.toUpperCase()} ${String(path)}`,
            method,
            regexp: path instanceof RegExp,
            pattern: path instanceof RegExp ? path : new RegExp(`^${String(path).replace(/:\w+/g, '[^/]+')}$`),
          })),
        )
      : [],
  )
}

/** Fake fetch for the live OFF lookups and ntfy: nothing found, every message taken. */
const offline = (async (url: string) =>
  new Response(String(url).includes('ntfy') ? '' : '{}', { status: String(url).includes('ntfy') ? 200 : 404 })) as unknown as typeof fetch

/**
 * A database with the people in order (B first, so B's ids are the same with and without A), each seeded. mode
 * 'header': AUTH=header, every request through the trusted proxy with the person's name (their account of before:
 * auth/header.ts).
 */
async function world(database: TestDatabase, people: ('A' | 'B')[], mode: 'accounts' | 'header' = 'accounts') {
  const { orm } = await database.open()
  // Signing in (AUTH=accounts, the default): each person signs in with their password, on a device of their own.
  const header = { AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'nobody-here' }
  const app = createApp(orm, { fetch: offline }, { rateLimit: { scale: 0 }, ...(mode === 'header' && { auth: authSettings(header), log: () => {} }) })
  const as: Record<string, Client> = {}
  const ids: Partial<Record<'A' | 'B', Ids>> = {}
  const users: Partial<Record<'A' | 'B', string>> = {}
  for (const who of people) {
    const id = await createUser(orm.em.fork(), { username: who.toLowerCase(), displayName: who, role: 'member' })
    await orm.em.fork().nativeUpdate(User, { id }, { passwordHash: await hashPassword(`${who} password, long enough`) })
    await startUser(userEm(orm, id))
    users[who] = id
    if (mode === 'header') {
      as[who] = client(app, { 'Remote-User': who })
      expect((await request(app).get('/api/me').set('Remote-User', who).expect(200)).body.id).toBe(id)
    } else {
      const signedIn = await request(app)
        .post('/api/auth/login')
        .send({ username: who, password: `${who} password, long enough` })
        .expect(200)
      expect(signedIn.body.id).toBe(id)
      as[who] = client(app, { Cookie: String(signedIn.headers['set-cookie']).split(';')[0] })
    }
    ids[who] = await seed(as[who], who)
  }
  return { orm, app, as, ids, users }
}

/** The answers to calls, in order, as text; each 2xx, or the refusal its call names. */
async function answers(as: Client, calls: Call[], show = shown) {
  const texts: string[] = []
  for (const c of calls) {
    const answer = await as(c)
    expectStatus(label(c), answer, c.status)
    texts.push(show(c, answer))
  }
  return texts
}

// The ntfy servers saved here are ones the admin lists (NTFY_SERVERS, reminders.ts; the routes read process.env).
beforeEach(() => void vi.stubEnv('NTFY_SERVERS', 'http://ntfy.test'))
afterEach(() => void vi.unstubAllEnvs())

/** The date of every test here: a Monday. */
function onAMonday() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

/** A real Postgres server answers each query later than SQLite or PGlite in this process: more time there. */
const timeoutOn = (database: TestDatabase) => (database.kind === 'postgres' ? 900_000 : 180_000)

async function asIfAlone(database: TestDatabase, mode: 'accounts' | 'header') {
  // With A: B's answers, then A's ids, then B's writes under A's keys; A's data before and after.
  const both = await world(database, ['B', 'A'], mode)
  const a = both.ids.A!
  const b = both.ids.B!
  const readsOfA = reads(a)
  const aBefore = await answers(both.as.A, readsOfA)
  const withA = {
    reads: await answers(both.as.B, reads(b)),
    foreign: await answers(both.as.B, foreignIds(a, b)),
    same: await answers(both.as.B, sameKeys(a, b), (c, answer) => shown(c, { ...answer, text: withoutIds(answer.text) })),
    after: await answers(both.as.B, reads(b, true), (c, answer) => `${c.path} ${answer.status} ${withoutIds(answer.text)}`),
  }
  expect(await answers(both.as.A, readsOfA), "A's answers after B's requests").toEqual(aBefore)
  for (const text of withA.reads) expect(text, "an answer to B with A's data in it").not.toMatch(/Ann/)

  // Without A: B alone, the same data, the same requests (A's ids are no row's here).
  const alone = await world(database, ['B'], mode)
  expect(alone.ids.B).toEqual(b)
  const withoutA = {
    reads: await answers(alone.as.B, reads(b)),
    foreign: await answers(alone.as.B, foreignIds(a, b)),
    same: await answers(alone.as.B, sameKeys(a, b), (c, answer) => shown(c, { ...answer, text: withoutIds(answer.text) })),
    after: await answers(alone.as.B, reads(b, true), (c, answer) => `${c.path} ${answer.status} ${withoutIds(answer.text)}`),
  }
  expect(withA.reads).toEqual(withoutA.reads)
  expect(withA.foreign).toEqual(withoutA.foreign)
  expect(withA.same).toEqual(withoutA.same)
  expect(withA.after).toEqual(withoutA.after)
}

// Who a request is for is the same on every database (the owner filter's SQL on each: owner.test.ts, orm.test.ts):
// the routes as two people on one, SQLite in memory.
describe('on SQLite', () => {
  const database = testDatabases[0]
  onAMonday()

  test("as B, every route answers as if B were alone: nothing of A's, A's ids are no rows, A's keys B's own", async () => {
    await asIfAlone(database, 'accounts')
  }, 180_000)

  // AUTH=header: the same, the two named by the proxy's header.
  test('AUTH=header: as B, every route answers as if B were alone', async () => {
    await asIfAlone(database, 'header')
  }, 180_000)
})

// ON DELETE CASCADE is the database's own: on each.
describeDatabases(testDatabases)('on $name', (database) => {
  onAMonday()
  const timeout = timeoutOn(database)

  test(
    "deleting a person deletes every row of theirs, through every table (ON DELETE CASCADE), and nobody else's",
    async () => {
      const { orm, as, ids, users } = await world(database, ['B', 'A'])
      // What only the reminder check writes, for both.
      for (const who of ['A', 'B'] as const) {
        const em = userEm(orm, users[who]!)
        await em.insert(ReminderSent, { date: '2026-12-07', kind: 'weighIn', sentAt: '2026-12-07T09:00:00.000Z' })
        await em.insert(SupplementSlotReminderSent, { date: '2026-12-07', slot: 'lunch', sentAt: '2026-12-07T19:00:00.000Z' })
      }
      // Every row, whoever's (around the filter, as tests may).
      const tables = ownedEntities.map((entity) => entity.meta.tableName).sort()
      async function rowsOf() {
        const rows: Record<string, Record<string, number>> = {}
        for (const table of tables) {
          const counts: { user_id: string; n: unknown }[] = await orm.em
            .fork()
            .getConnection()
            .execute(`select user_id, count(*) as n from ${table} group by user_id`)
          rows[table] = Object.fromEntries(counts.map((row) => [row.user_id, Number(row.n)]))
        }
        return rows
      }
      const before = await rowsOf()
      expect(
        tables.filter((table) => !before[table][users.A!] || !before[table][users.B!]),
        'tables without rows of both',
      ).toEqual([])
      const readsOfB = await answers(as.B, reads(ids.B!))

      await orm.em.fork().nativeDelete(User, { id: users.A! })
      const after = await rowsOf()
      for (const table of tables) {
        expect(after[table][users.A!], `${table}: A's rows`).toBeUndefined()
        expect(after[table][users.B!], `${table}: B's rows`).toBe(before[table][users.B!])
      }
      expect(await answers(as.B, reads(ids.B!))).toEqual(readsOfB)
    },
    timeout,
  )
})

test('every route of the app is in the isolation suite, or exempt with the reason', async () => {
  const orm = sqliteOrm(':memory:') as Orm
  onTestFinished(() => orm.close())
  const routes = routesOf(createApp(orm)) // (no query: the routes only)
  const ids: Ids = {
    who: 'B',
    groups: [1, 2],
    exercises: [1, 2, 3],
    plans: [1, 2],
    holiday: 3,
    entries: [1, 2],
    milestone: 1,
    band: 1,
    gym: 1,
    gymColours: [1, 2],
    activity: 1,
    foods: [1, 2, 3],
    recipe: 4,
    combo: 1,
    diary: [1, 2, 3],
    supplements: [1, 2],
    barcodes: ['1234', '5678'],
  }
  const hit = new Set<string>()
  for (const c of [...reads(ids), ...foreignIds(ids, ids), ...sameKeys(ids, ids)]) {
    const path = c.path.split('?')[0]
    const route = routes.find((r) => r.method === c.method && r.pattern.test(path) && !r.regexp)
    expect(route, `${c.method} ${c.path}: no such route`).toBeDefined()
    hit.add(route!.name)
  }
  // Routes taking a row's id (:id, :exerciseId) must be tried with A's (foreignIds); so must those taking ids in the body.
  const withIds = new Set(foreignIds(ids, ids).map((c) => routes.find((r) => r.method === c.method && r.pattern.test(c.path.split('?')[0]) && !r.regexp)!.name))
  // A reference food's id ("bls:C133000"): foods.db, nobody's. A session's id: auth/routes.test.ts tries another's;
  // an identity's: auth/oidc.test.ts; a passkey's: auth/passkeys.test.ts; an API token's: auth/api-tokens.test.ts.
  // A skill's id: the app's own list (shared/training/skills/skills.ts), nobody's.
  const notRows = [
    'GET /api/foods/ref/:id',
    'GET /api/skills/:id',
    'PUT /api/skills/:id/followed',
    'DELETE /api/skills/:id/followed',
    'GET /api/skills/:id/step',
    'POST /api/skills/:id/step',
    'DELETE /api/auth/sessions/:id',
    'DELETE /api/auth/identities/:id',
    'PUT /api/auth/passkeys/:id',
    'DELETE /api/auth/passkeys/:id',
    'DELETE /api/me/tokens/:id',
  ]
  // A person's or an invite's id: accounts, not rows of anyone's data (auth/people.test.ts).
  notRows.push(...routes.filter((r) => r.name.includes(' /api/admin/')).map((r) => r.name))
  const takeIds = routes.filter((r) => /:(id|exerciseId)\b/.test(r.name) && !notRows.includes(r.name)).map((r) => r.name)
  const bodyIds = [
    'POST /api/exercises',
    'PUT /api/exercises/:id',
    'POST /api/plan',
    'PUT /api/plan/:id',
    'PUT /api/plans/:id/days/:weekday/order',
    'POST /api/milestones',
    'PUT /api/milestones/:id',
    'POST /api/days/:date/diary',
    'POST /api/recipes',
    'PUT /api/recipes/:id',
    'POST /api/combos',
    'PUT /api/combos/:id',
    'PUT /api/gyms/:id',
    'POST /api/days/:date/diary/combo',
  ]
  expect(
    [...takeIds, ...bodyIds].filter((name) => !withIds.has(name)),
    "routes with ids not tried with A's",
  ).toEqual([])
  // Besides the exempt ones, only the rate limit on every export (its path a pattern; createApp) is in no list.
  const missing = routes.filter((r) => !hit.has(r.name) && !(r.name in exempt) && !r.regexp)
  expect(
    missing.map((r) => r.name),
    'routes in no list of the isolation suite',
  ).toEqual([])
  expect(Object.keys(exempt).filter((name) => !routes.some((r) => r.name === name))).toEqual([])
})
