// The adapter as Claude Code starts it: `node mcp/server.ts`, over stdio. Against the real app (a testApp listening
// on a free port, a real token), through the recipe flow, the holiday flow, setting training up and a skill's step, which pin the tools' requests against
// the routes that take them; and the start without PUMPERNICKEL_URL.
import { execFile } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import type { Express } from 'express'
import request from 'supertest'
import { makeApiToken } from '../server/auth/api-tokens.ts'
import { authSettings } from '../server/auth/settings.ts'
import { firstUserId } from '../server/platform/users.ts'
import { signedInCookie, testApp } from '../server/testing/test-databases.ts'
import { addDays, localDate } from '../shared/dates.ts'

const root = path.join(import.meta.dirname, '..')

// Starting node and the SDK twice, and the app's requests, on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

/** No call to another server (the food routes' live lookups). */
const offline = (async () => {
  throw new Error('offline')
}) as typeof fetch

test('without PUMPERNICKEL_URL it does not start: it says why on stderr and exits with 1', async () => {
  const run = promisify(execFile)(process.execPath, ['mcp/server.ts'], { cwd: root, env: { PATH: process.env.PATH } })
  await expect(run).rejects.toMatchObject({
    code: 1,
    stdout: '',
    stderr: 'Pumpernickel MCP: PUMPERNICKEL_URL is not set: the address you open Pumpernickel at, e.g. https://pumpernickel.example.com.\n',
  })
})

/**
 * The adapter started over stdio against app (listening on a free port) with token; call runs a tool and answers its
 * JSON, failing the test on a tool error; stderr is what the adapter printed.
 */
async function adapterFor(app: Express, token: string) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const client = new Client({ name: 'test', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['mcp/server.ts'],
    cwd: root,
    env: { PUMPERNICKEL_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, PUMPERNICKEL_TOKEN: token },
    stderr: 'pipe',
  })
  const out = { stderr: '' }
  transport.stderr?.on('data', (chunk) => (out.stderr += chunk))
  await client.connect(transport)
  onTestFinished(() => client.close())
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args })
    const [{ text }] = result.content as { text: string }[]
    expect(result.isError, `${name}: ${text}`).toBeFalsy()
    return JSON.parse(text)
  }
  return { call, out }
}

test('a recipe made, read, logged and its ingredient archived, by the tools against the real app', async () => {
  const { app, orm } = await testApp({ fetch: offline }, { auth: authSettings({}) }) // AUTH=accounts: tokens work
  const { token } = await makeApiToken(orm.em.fork(), await firstUserId(orm.em.fork()), { name: 'Claude', scope: 'write' })
  const oats = await request(app)
    .post('/api/your-foods')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Haferflocken', unit: 'g', nutrients: { kcal: 370, protein: 13.5, carbs: 58.7, fat: 7 } })
    .expect(201)
  const { call, out } = await adapterFor(app, token)

  const found = await call('search_foods', { query: 'hafer' })
  expect(found.yours.map((food: { foodId: number; name: string }) => [food.foodId, food.name])).toEqual([[oats.body.foodId, 'Haferflocken']])
  const soy = await call('create_food', { name: 'Sojadrink', unit: 'ml', nutrients: { kcal: 33, protein: 3, carbs: 0.5, fat: 1.8 } })
  const made = await call('create_recipe', {
    name: 'Mini Hafer Frühstück',
    servings: 1,
    ingredients: [
      { foodId: soy.foodId, amount: 100 },
      { foodId: oats.body.foodId, amount: 20 },
    ],
  })
  // Per 100 g: the ingredients' sum ÷ their 120 g (100 ml count as 100 g) × 100: kcal (33 + 74) ÷ 1.2, protein
  // (3 + 2.7) ÷ 1.2, carbs (0.5 + 11.74) ÷ 1.2, fat (1.8 + 1.4) ÷ 1.2; sugar known by none: unknown. One portion: 120 g.
  const recipe = await call('get_recipe', { id: made.foodId })
  expect(recipe).toMatchObject({
    name: 'Mini Hafer Frühstück',
    servings: 1,
    rawWeight: 120,
    nutrients: { kcal: 89.17, protein: 4.75, carbs: 10.2, fat: 2.67, sugar: null },
    portions: [{ name: 'Portion', amount: 120 }],
  })
  await call('log_food', { date: '2026-12-20', meal: 'breakfast', foodId: made.foodId, portionName: 'Portion', portionCount: 1 })
  const day = await call('get_day', { date: '2026-12-20' })
  const breakfast = day.meals.find((meal: { key: string }) => meal.key === 'breakfast')
  expect(breakfast.entries).toMatchObject([{ name: 'Mini Hafer Frühstück', amount: 120, portionName: 'Portion', portionCount: 1 }])
  expect(day.totals).toMatchObject({ kcal: 107, protein: 5.7, carbs: 12.2, fat: 3.2 })
  // The soy drink is an ingredient: archived, not deleted.
  expect(await call('archive_food', { id: soy.foodId })).toEqual({ archived: true })
  expect(out.stderr).toBe('')
})

test('a holiday planned with dips kept apart, and its dips logged, by the tools against the real app: the usual progression goes on afterwards', async () => {
  const { app, orm } = await testApp({ fetch: offline }, { auth: authSettings({}) })
  const person = await firstUserId(orm.em.fork())
  const { token } = await makeApiToken(orm.em.fork(), person, { name: 'Claude', scope: 'write' })
  // The muscle groups Chest and Triceps, made in the app (a token makes no groups); Dips by the tool.
  const cookie = await signedInCookie(orm, person)
  const makeGroup = async (name: string) => (await request(app).post('/api/groups').set('Cookie', cookie).send({ name }).expect(201)).body
  const chest = await makeGroup('Chest')
  const triceps = await makeGroup('Triceps')
  const { call, out } = await adapterFor(app, token)

  const dips = await call('create_exercise', { name: 'Dips', groupIds: [chest.id, triceps.id], secondaryGroupIds: [triceps.id], equipment: ['dip-bars'] })
  expect(await call('list_exercises')).toMatchObject([{ id: dips.id, name: 'Dips', secondaryGroupIds: [triceps.id], track: 'sets', equipment: ['dip-bars'] }])
  const [usual] = await call('list_plans')
  await call('add_plan_entry', { planId: usual.id, weekday: 3, exerciseId: dips.id, sets: '3', reps: '8–12' })
  // At home, Wednesday 16 Dec: 3 × 10 at +20 kg.
  const weighted = [1, 2, 3].map((setNumber) => ({ setNumber, reps: 10, weightKg: 20 }))
  await call('log_sets', { date: '2026-12-16', exerciseId: dips.id, setsDone: 3, sets: weighted })
  // The holiday, 21–31 Dec: its week a copy of the usual plan, dips kept apart and changed there only.
  const holiday = await call('create_holiday', { startsOn: '2026-12-21', endsOn: '2026-12-31', note: 'No harness', equipment: ['bands'] })
  expect(await call('list_holidays')).toMatchObject([{ id: holiday.id, equipment: ['bands'] }])
  await call('keep_apart', { holidayId: holiday.id, exerciseId: dips.id, apart: true })
  const [holidayDips] = await call('get_plan', { planId: holiday.id })
  expect(holidayDips).toMatchObject({ weekday: 3, exerciseId: dips.id, sets: '3', reps: '8–12', apart: true })
  await call('update_plan_entry', { planId: holiday.id, entryId: holidayDips.id, sets: '4', reps: '12–15' })
  // On holiday, Wednesday 23 Dec: 3 × 15 and 13, at body weight; nothing kept apart before it is Last time.
  const sets = [15, 15, 15, 13].map((reps, index) => ({ setNumber: index + 1, reps }))
  const logged = await call('log_sets', { date: '2026-12-23', exerciseId: dips.id, setsDone: 4, sets })
  expect(logged).toMatchObject({ exerciseId: dips.id, sets: '4', reps: '12–15', setsDone: 4, apart: true, previous: null })
  expect(logged.details.map((set: { reps: number; weightKg: number | null }) => [set.reps, set.weightKg])).toEqual([
    [15, null],
    [15, null],
    [15, null],
    [13, null],
  ])
  // A week later on holiday it goes on from 23 Dec; back home on 6 Jan from 16 Dec, the usual plan as it was.
  const lastTime = async (date: string) =>
    (await call('get_training_day', { date })).entries.find((entry: { exerciseId: number }) => entry.exerciseId === dips.id)
  expect((await lastTime('2026-12-30')).previous.date).toBe('2026-12-23')
  expect(await lastTime('2027-01-06')).toMatchObject({ reps: '8–12', apart: false, previous: { date: '2026-12-16' } })
  expect(await call('get_plan', { planId: usual.id })).toMatchObject([{ exerciseId: dips.id, sets: '3', reps: '8–12', apart: false }])
  // The week of 23 Dec: Chest has the 4 sets done, and none planned still (Wednesday's 4 are done).
  const week = (triceps: { setsDone: number }, secondarySets: string) => ({
    start: '2026-12-21',
    end: '2026-12-27',
    groups: [expect.objectContaining({ name: 'Chest', setsDone: 4, setsPlanned: 0 }), expect.objectContaining({ name: 'Triceps', ...triceps })],
    secondarySets,
  })
  expect(await call('get_week', { date: '2026-12-23' })).toEqual(week({ setsDone: 4 }, 'full'))
  // The person counts helping muscles as half (Plan): so does the tool.
  await request(app).put('/api/settings').set('Cookie', cookie).send({ secondarySets: 'half' }).expect(200)
  expect(await call('get_week', { date: '2026-12-23' })).toEqual(week({ setsDone: 2 }, 'half'))
  expect(out.stderr).toBe('')
})

test('training set up by the tools against the real app: exercises of the library, one changed and linked, a gym, the equipment, a swap on holiday, the check-in', async () => {
  const { app, orm } = await testApp({ fetch: offline }, { auth: authSettings({}) })
  const { token } = await makeApiToken(orm.em.fork(), await firstUserId(orm.em.fork()), { name: 'Claude', scope: 'write' })
  const { call, out } = await adapterFor(app, token)

  const added = await call('add_library_exercises', { libraryIds: ['overhead-press', 'pike-push-up'] })
  expect(added).toMatchObject({ notLinked: [], exercises: [{ libraryId: 'overhead-press' }, { libraryId: 'pike-push-up' }] })
  const [press, pike] = added.exercises
  // One of your own, renamed, given a rest and linked: the link fills in what it needs (nothing).
  const own = await call('create_exercise', { name: 'Presses on the floor', groupIds: [press.groupIds[0]] })
  await call('update_exercise', { exerciseId: own.id, name: 'Floor press-ups', restSeconds: 90, track: 'amount' })
  expect(await call('link_exercise', { exerciseId: own.id, libraryId: 'push-up' })).toMatchObject({
    name: 'Floor press-ups',
    restSeconds: 90,
    track: 'amount',
    equipment: [],
    libraryId: 'push-up',
  })
  expect((await call('get_library_exercise', { libraryId: 'push-up' })).yours).toEqual({ exerciseId: own.id, name: 'Floor press-ups', linked: true })

  const gym = await call('create_gym', { name: 'Boulder hall', colours: [{ name: 'Yellow', swatch: 'yellow' }] })
  const [yellow] = gym.colours
  await call('update_gym', { gymId: gym.id, colours: [{ name: 'White', swatch: 'white' }, { id: yellow.id }] })
  const [listed] = await call('list_gyms')
  expect(listed.colours.map(({ name }: { name: string }) => name)).toEqual(['White', 'Yellow'])

  // At home there is a barbell; on the holiday only bands and a pull-up bar: pike push-ups, which are yours, stand in.
  expect(await call('update_training_settings', { equipment: ['barbell'] })).toMatchObject({ equipment: ['barbell'], secondarySets: 'full' })
  await call('create_holiday', { startsOn: '2027-02-10', endsOn: '2027-02-18', equipment: ['bands', 'pull-up-bar'] })
  const away = await call('suggest_swaps', { exerciseId: press.id, date: '2027-02-10' })
  expect(away.equipment.toSorted()).toEqual(['bands', 'pull-up-bar'])
  expect(away.swaps.slice(0, 3)).toContainEqual({ exerciseId: pike.id, name: pike.name, needs: [], measure: 'reps' })
  expect((await call('suggest_swaps', { exerciseId: press.id, date: '2027-03-10' })).equipment).toEqual(['barbell'])

  await call('log_sets', { date: '2027-02-10', exerciseId: pike.id, setsDone: 3 })
  expect((await call('get_check_in', { date: '2027-02-15' })).training.days).toMatchObject({ done: 1 })
  expect(out.stderr).toBe('')
})

test('a skill followed, its first step planned, held twice and moved on from, by the tools against the real app', async () => {
  const { app, orm } = await testApp({ fetch: offline }, { auth: authSettings({}) })
  const { token } = await makeApiToken(orm.em.fork(), await firstUserId(orm.em.fork()), { name: 'Claude', scope: 'write' })
  const { call, out } = await adapterFor(app, token)
  const today = localDate()
  const weekdayOf = (date: string) => new Date(`${date}T12:00:00`).getDay() || 7
  const tuck = 'tuck-front-lever'
  const skillId = 'front-lever'

  expect(await call('follow_skill', { skillId })).toEqual({ followed: true })
  const planned = await call('move_step', { skillId, to: tuck, weekdays: [weekdayOf(today)] })
  expect(planned).toMatchObject({ step: { libraryId: tuck, name: 'Tuck front lever' }, startsOn: today, holidayUntil: null })
  const sets = [1, 2, 3].map((setNumber) => ({ setNumber, reps: 15 }))
  for (const days of [-5, -2]) await call('log_sets', { date: addDays(today, days), exerciseId: planned.exerciseId, setsDone: 3, sets })
  const { entries } = await call('get_training_day', { date: today })
  expect(entries).toMatchObject([{ exerciseId: planned.exerciseId, skill: { id: skillId, standing: 'ready', to: ['advanced-tuck-front-lever'], upTo: 15 } }])

  const moved = await call('move_step', { skillId, to: entries[0].skill.to[0], from: tuck })
  expect(moved).toMatchObject({ step: { name: 'Advanced tuck front lever' }, startsOn: today })
  expect(await call('get_plan', { planId: moved.planId })).toMatchObject([{ exerciseId: moved.exerciseId, sets: '3', reps: '8–12 s' }])
  const skill = await call('get_skill', { skillId })
  expect(skill).toMatchObject({ name: 'Front lever', followed: true, step: { name: 'Advanced tuck front lever' }, level: 2, levels: 4 })
  expect(skill.steps.slice(0, 2)).toMatchObject([
    { state: 'reached', best: { amounts: [15, 15, 15] } },
    { state: 'training', planned: [weekdayOf(today)] },
  ])
  expect(out.stderr).toBe('')
})
