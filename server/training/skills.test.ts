// The skills through their routes (/api/skills): which ones a person follows, and what an answer about one is worked out
// from (the person's sets, milestones and plan). The rules themselves are pinned in shared/training/skills/*.test.ts.
import request from 'supertest'
import { createApp } from '../app.ts'
import { startUser } from '../db.ts'
import { addDays } from '../../shared/dates.ts'
import type { SkillDetail, SkillSummary } from '../../shared/training/skills/answers.ts'
import { createUser } from '../platform/users.ts'
import { userEm } from '../platform/owner.ts'
import { getSetting, setSetting } from '../settings/settings.ts'
import { expectStatus, send } from '../testing/requests.ts'
import { captureQueries, firstUserEm, signedInCookie, testApp, testDatabase } from '../testing/test-databases.ts'
import { addFromLibrary, type Call, callsTo, logSets, planOn } from '../testing/training.ts'

const today = '2026-12-07'
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T12:00:00`) }) // a Monday
})
afterEach(() => vi.useRealTimers())

const tuck = 'tuck-front-lever'
const advanced = 'advanced-tuck-front-lever'

const list = async (call: Call) => (await call('get', '/api/skills')).body as SkillSummary[]
const detail = async (call: Call, id = 'front-lever') => (await call('get', `/api/skills/${id}`)).body as SkillDetail
const stepIn = async (call: Call, exercise: string, id?: string) => (await detail(call, id)).steps.find((step) => step.exercise === exercise)!
const states = async (call: Call) => (await detail(call)).steps.map(({ state }) => state)
const follows = async (call: Call) => (await list(call)).filter(({ followed }) => followed).map(({ id }) => id)

/** The app for one person. */
async function setUp() {
  const { app, orm } = await testApp()
  return { app, orm, call: callsTo(app) }
}

describe('following', () => {
  test('every skill in order, followed or not; followed twice once, unfollowed twice not at all', async () => {
    const { call } = await setUp()
    expect((await list(call)).map(({ id, followed }) => [id, followed])).toEqual([
      ['front-lever', false],
      ['handstand-push-up', false],
      ['wall-handstand', false],
    ])
    await call('delete', '/api/skills/front-lever/followed') // not followed: nothing to do
    expect(await follows(call)).toEqual([])
    for (const id of ['wall-handstand', 'front-lever', 'front-lever']) await call('put', `/api/skills/${id}/followed`)
    expect(await follows(call)).toEqual(['front-lever', 'wall-handstand'])
    expect((await detail(call)).followed).toBe(true)
    for (let i = 0; i < 2; i++) await call('delete', '/api/skills/front-lever/followed')
    expect(await follows(call)).toEqual(['wall-handstand'])
  })

  test('a skill there is none of: 404, nothing stored', async () => {
    const { app, orm } = await setUp()
    for (const [method, path] of [
      ['get', '/api/skills/planche'],
      ['put', '/api/skills/planche/followed'],
      ['delete', '/api/skills/planche/followed'],
    ] as const)
      expect((await send(app, method, path, undefined, { status: 404 })).body).toEqual({ error: 'There is no such skill.' })
    expect(await getSetting(await firstUserEm(orm), 'skills')).toBeUndefined()
  })

  test('the ones a newer version stored are not shown, and stay', async () => {
    const { call, orm } = await setUp()
    const stored = async () => getSetting(await firstUserEm(orm), 'skills')
    await setSetting(await firstUserEm(orm), 'skills', ['planche', 'front-lever'])
    expect(await follows(call)).toEqual(['front-lever'])
    await call('put', '/api/skills/wall-handstand/followed')
    expect(await stored()).toEqual(['planche', 'front-lever', 'wall-handstand'])
    await call('delete', '/api/skills/front-lever/followed')
    expect(await stored()).toEqual(['planche', 'wall-handstand'])
  })

  test('a setting that is no list follows nothing', async () => {
    const { call, orm } = await setUp()
    await setSetting(await firstUserEm(orm), 'skills', { front: true })
    expect(await follows(call)).toEqual([])
    await call('put', '/api/skills/front-lever/followed')
    expect(await follows(call)).toEqual(['front-lever'])
  })
})

describe('how far one is', () => {
  test('nothing logged: the first step, nothing of the person’s', async () => {
    const { call } = await setUp()
    expect((await list(call))[0]).toEqual({ id: 'front-lever', followed: false, step: tuck, level: 1, levels: 4, done: false })
    const { steps, needs, line } = await detail(call)
    expect(steps[0]).toEqual({
      exercise: tuck,
      target: { sets: 3, amount: 15 },
      level: 1,
      state: 'open',
      exerciseId: null,
      tracked: true,
      planned: [],
      best: null,
    })
    expect(needs.map(({ exercise, met }) => [exercise, met])).toEqual([
      ['pull-up', false],
      ['inverted-row', false],
      ['hollow-hold', false],
    ])
    expect(line).toEqual([])
  })

  test('the sets, the milestones and the plan, up to and with today', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck, advanced, 'pull-up', 'front-lever')
    await logSets(call, '2026-11-26', own[tuck], [15, 15, 15])
    await logSets(call, today, own[tuck], [16, 15, 15])
    await logSets(call, '2026-12-08', own[advanced], [12, 12, 12]) // tomorrow: not yet
    await planOn(call, 4, own[tuck])
    await planOn(call, 1, own[tuck])
    await call('post', '/api/milestones', { date: '2026-01-01', exerciseId: own['pull-up'], reps: 8 })

    const { steps, needs, line, step } = await detail(call)
    expect(steps[0]).toMatchObject({ state: 'reached', exerciseId: own[tuck], planned: [1, 4], best: { date: today, amounts: [16, 15, 15] } })
    expect(steps[1]).toMatchObject({ state: 'open', exerciseId: own[advanced], best: null })
    expect(step).toBe(tuck)
    expect(needs[0]).toMatchObject({ exercise: 'pull-up', met: true })
    expect(line.map(({ date, value }) => [date, value])).toEqual([
      ['2026-11-26', 1.99],
      [today, 1.99],
    ])
    await call('post', '/api/milestones', { date: '2026-01-01', exerciseId: own['front-lever'], reps: 5 })
    expect((await list(call))[0]).toMatchObject({ step: tuck, done: true })
  })

  test('a day done without a number counts as done, one taken back does not; an exercise of no link neither', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck, advanced)
    await call('put', `/api/days/2026-12-01/exercises/${own[tuck]}`, { setsDone: 2 })
    expect(await states(call)).toEqual(['training', 'open', 'open', 'open', 'open'])
    await call('put', `/api/days/2026-12-02/exercises/${own[advanced]}`, { setsDone: 2 })
    expect((await states(call)).slice(0, 2)).toEqual(['training', 'training'])
    await call('put', `/api/days/2026-12-02/exercises/${own[advanced]}`, { setsDone: 0 })
    expect((await states(call)).slice(0, 2)).toEqual(['training', 'open'])
    await call('put', `/api/exercises/${own[tuck]}/library`, { libraryId: null })
    expect(await stepIn(call, tuck)).toMatchObject({ state: 'open', exerciseId: null })
  })

  test('two exercises that are one step: their sessions by date, archived ones too', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck)
    const copy = ((await call('post', `/api/exercises/${own[tuck]}/copy`, { name: 'Tuck on rings' })).body as { id: number }).id
    await logSets(call, '2026-12-01', own[tuck], [15, 15, 15])
    await logSets(call, '2026-12-03', copy, [15, 15, 15])
    expect(await stepIn(call, tuck)).toMatchObject({ state: 'reached', exerciseId: own[tuck] })
    const exercises = (await call('get', '/api/exercises')).body as { id: number }[]
    await call('put', `/api/exercises/${own[tuck]}`, { ...exercises.find(({ id }) => id === own[tuck]), archived: true })
    expect(await stepIn(call, tuck)).toMatchObject({ state: 'reached', exerciseId: copy })
  })

  test('cut short: skipped after some sets', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck)
    await logSets(call, '2026-11-30', own[tuck], [15, 15, 15])
    await logSets(call, '2026-12-02', own[tuck], [9]) // passed over, being cut short
    await logSets(call, '2026-12-04', own[tuck], [15, 15, 15])
    expect((await stepIn(call, tuck)).state).toBe('training')
    await planOn(call, 3, own[tuck])
    await call('put', `/api/days/2026-12-02/exercises/${own[tuck]}/skip`)
    expect((await stepIn(call, tuck)).state).toBe('reached')
  })

  test('a holiday: sessions kept apart are no part of it, and its plan is not the usual one', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck, advanced)
    await planOn(call, 1, own[tuck])
    const holiday = (await call('post', '/api/holidays', { startsOn: '2026-12-04', endsOn: '2026-12-13' })).body as { id: number }
    const { id } = ((await call('get', `/api/plan?plan=${holiday.id}`)).body as { id: number }[])[0]
    await call('delete', `/api/plan/${id}`)
    await planOn(call, 2, own[advanced], { planId: holiday.id })
    await logSets(call, '2026-12-01', own[tuck], [15, 15, 15])
    await logSets(call, '2026-12-05', own[tuck], [15, 15, 15])
    expect(await stepIn(call, tuck)).toMatchObject({ state: 'reached', planned: [1] })
    expect(await stepIn(call, advanced)).toMatchObject({ state: 'open', planned: [] })
    await call('put', `/api/holidays/${holiday.id}/apart/${own[tuck]}`)
    expect(await stepIn(call, tuck)).toMatchObject({ state: 'training', best: { date: '2026-12-01' } })
    await logSets(call, '2026-12-05', own[advanced], [12, 12, 12])
    expect((await stepIn(call, tuck)).state).toBe('training')
    await call('put', `/api/holidays/${holiday.id}/apart/${own[advanced]}`)
    expect(await stepIn(call, advanced)).toMatchObject({ state: 'open', best: null })
  })

  test('the plan in force tomorrow: one that starts then counts already', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck, advanced)
    await call('put', '/api/plans/1', { startsOn: '2026-11-02' })
    await planOn(call, 1, own[tuck])
    const next = (await call('post', '/api/plans', { startsOn: '2026-12-08' })).body as { id: number }
    const { id } = ((await call('get', `/api/plan?plan=${next.id}`)).body as { id: number }[])[0]
    await call('put', `/api/plan/${id}`, { weekday: 1, exerciseId: own[advanced], sets: '3', reps: '8–12 s', notes: '', optional: false })
    expect((await list(call))[0]).toMatchObject({ step: advanced, level: 2 })
    expect((await detail(call)).steps.map(({ planned }) => planned)).toEqual([[], [1], [], [], []])
  })

  test('as many queries for a year of sessions as for one, for every skill and one', async () => {
    const { call, orm } = await setUp()
    const own = await addFromLibrary(call, tuck, advanced, 'pull-up')
    const queries = captureQueries(orm)
    const countOf = async (path: string) => {
      queries.length = 0
      await call('get', path)
      return queries.length
    }
    const paths = ['/api/skills', '/api/skills/front-lever']
    await logSets(call, '2026-12-01', own[tuck], [15, 15, 15])
    const few = [await countOf(paths[0]), await countOf(paths[1])]
    for (let i = 1; i <= 12; i++) for (const id of Object.values(own)) await logSets(call, addDays('2026-12-01', -3 * i), id, [9, 9])
    expect([await countOf(paths[0]), await countOf(paths[1])]).toEqual(few)
    expect(few[0]).toBeLessThan(20)
  })
})

test('two people: neither sees the other’s sets, plan or skills, nor changes them', async () => {
  const { orm } = await testDatabase()
  const app = createApp(orm)
  const person = async (username: string): Promise<Call> => {
    const id = await createUser(orm.em.fork(), { username, displayName: username, role: 'member' })
    await startUser(userEm(orm, id))
    const cookie = await signedInCookie(orm, id)
    return async (method, path, body) => {
      const asked = request(app)[method](path).set('Cookie', cookie).set('Content-Type', 'application/json')
      const answer = body ? await asked.send(body) : await asked
      expectStatus(`${method} ${path}`, answer)
      return answer
    }
  }
  const [ann, bea] = [await person('ann'), await person('bea')]
  const own = await addFromLibrary(ann, tuck)
  await logSets(ann, '2026-12-01', own[tuck], [15, 15, 15])
  await planOn(ann, 1, own[tuck])
  await ann('put', '/api/skills/front-lever/followed')
  expect(await follows(bea)).toEqual([])
  expect(await stepIn(bea, tuck)).toMatchObject({ state: 'open', exerciseId: null, planned: [], best: null })
  await bea('put', '/api/skills/wall-handstand/followed')
  await bea('delete', '/api/skills/front-lever/followed')
  expect(await follows(ann)).toEqual(['front-lever'])
  expect(await stepIn(ann, tuck)).toMatchObject({ state: 'training', planned: [1] })
})
