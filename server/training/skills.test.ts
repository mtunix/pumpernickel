// The skills through their routes (/api/skills): which ones a person follows, and what an answer about one is worked out
// from (the person's sets, milestones and plan). The rules themselves are pinned in shared/training/skills/*.test.ts.
import request from 'supertest'
import { createApp } from '../app.ts'
import { startUser } from '../start.ts'
import { addDays } from '../../shared/dates.ts'
import type { SkillDetail, SkillSummary } from '../../shared/training/skills/answers.ts'
import { skills } from '../../shared/training/skills/skills.ts'
import type { DaySkill } from '../../shared/training/skills/standing.ts'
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
const summary = async (call: Call, id = 'front-lever') => (await list(call)).find((skill) => skill.id === id)!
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
    expect((await list(call)).map(({ id, followed }) => [id, followed])).toEqual(skills.map(({ id }) => [id, false]))
    await call('delete', '/api/skills/front-lever/followed') // not followed: nothing to do
    expect(await follows(call)).toEqual([])
    for (const id of ['wall-handstand', 'front-lever', 'front-lever']) await call('put', `/api/skills/${id}/followed`)
    expect(await follows(call)).toEqual(['wall-handstand', 'front-lever'])
    expect((await detail(call)).followed).toBe(true)
    for (let i = 0; i < 2; i++) await call('delete', '/api/skills/front-lever/followed')
    expect(await follows(call)).toEqual(['wall-handstand'])
  })

  test('a skill there is none of: 404, nothing stored', async () => {
    const { app, orm } = await setUp()
    for (const [method, path] of [
      ['get', '/api/skills/not-in-this-version'],
      ['put', '/api/skills/not-in-this-version/followed'],
      ['delete', '/api/skills/not-in-this-version/followed'],
    ] as const)
      expect((await send(app, method, path, undefined, { status: 404 })).body).toEqual({ error: 'There is no such skill.' })
    expect(await getSetting(await firstUserEm(orm), 'skills')).toBeUndefined()
  })

  test('the ones a newer version stored are not shown, and stay', async () => {
    const { call, orm } = await setUp()
    const stored = async () => getSetting(await firstUserEm(orm), 'skills')
    await setSetting(await firstUserEm(orm), 'skills', ['not-in-this-version', 'front-lever'])
    expect(await follows(call)).toEqual(['front-lever'])
    await call('put', '/api/skills/wall-handstand/followed')
    expect(await stored()).toEqual(['not-in-this-version', 'front-lever', 'wall-handstand'])
    await call('delete', '/api/skills/front-lever/followed')
    expect(await stored()).toEqual(['not-in-this-version', 'wall-handstand'])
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
    expect(await summary(call)).toEqual({ id: 'front-lever', followed: false, step: tuck, level: 1, levels: 4, done: false })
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
    expect(await summary(call)).toMatchObject({ step: tuck, done: true })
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

  test('only a muscle-up: the pull-up and the dip are reached, asked for alone as among all', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, 'bar-muscle-up')
    await logSets(call, '2026-11-20', own['bar-muscle-up'], [1])
    const doneIn = async () => (await list(call)).filter(({ done }) => done).map(({ id }) => id)
    expect(await doneIn()).toEqual(['dip', 'pull-up', 'muscle-up'])
    for (const id of await doneIn()) expect((await call('get', `/api/skills/${id}`)).body).toMatchObject({ id, done: true })
    expect((await call('get', '/api/skills/push-up')).body).toMatchObject({ done: false, step: 'wall-push-up' })
  })

  test('the plan in force tomorrow: one that starts then counts already', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, tuck, advanced)
    await call('put', '/api/plans/1', { startsOn: '2026-11-02' })
    await planOn(call, 1, own[tuck])
    const next = (await call('post', '/api/plans', { startsOn: '2026-12-08' })).body as { id: number }
    const { id } = ((await call('get', `/api/plan?plan=${next.id}`)).body as { id: number }[])[0]
    await call('put', `/api/plan/${id}`, { weekday: 1, exerciseId: own[advanced], sets: '3', reps: '8–12 s', notes: '', optional: false })
    expect(await summary(call)).toMatchObject({ step: advanced, level: 2 })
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
    expect(few[0]).toBe(few[1]) // and for every skill as for one, however many there are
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

describe('on the Training day', () => {
  type DayAnswer = { entries: { exerciseId: number; skill?: DaySkill }[] }
  const dayOn = async (call: Call, date: string) => (await call('get', `/api/days/${date}`)).body as DayAnswer
  /** What the day says of an exercise as a step (undefined: nothing). */
  const skillOn = async (call: Call, date: string, exerciseId: number) =>
    (await dayOn(call, date)).entries.find((entry) => entry.exerciseId === exerciseId)!.skill
  const full = [15, 15, 15]
  const next = '2026-12-10' // a Thursday

  /** The front lever followed, the tuck planned on Thursdays since November and done in full on 30 November and 3 December. */
  async function onTheTuck() {
    const { app, orm, call } = await setUp()
    await call('put', '/api/plans/1', { startsOn: '2026-11-02' })
    const own = await addFromLibrary(call, tuck, advanced, 'push-up')
    await planOn(call, 4, own[tuck])
    await planOn(call, 4, own['push-up'], { reps: '8–12' })
    for (const date of ['2026-11-30', '2026-12-03']) await logSets(call, date, own[tuck], full)
    await call('put', '/api/skills/front-lever/followed')
    return { app, orm, call, own }
  }

  test('a step of a followed skill says how it stands, from the sessions before the day; nothing else changes', async () => {
    const { call, own } = await onTheTuck()
    expect(await skillOn(call, next, own[tuck])).toEqual({ id: 'front-lever', standing: 'ready', to: [advanced], upTo: 15, goalReached: false, next: [] })
    expect(await skillOn(call, '2026-12-03', own[tuck])).toMatchObject({ standing: 'once' })
    const followed = await dayOn(call, next)
    expect(followed.entries.find(({ exerciseId }) => exerciseId === own['push-up'])).not.toHaveProperty('skill')
    await call('delete', '/api/skills/front-lever/followed')
    const { entries, ...rest } = followed
    expect(await dayOn(call, next)).toEqual({ ...rest, entries: entries.map(({ skill: _, ...entry }) => entry) })
    for (const entry of (await dayOn(call, next)).entries) expect(entry).not.toHaveProperty('skill')
  })

  test('the planned range counts; an extra goes by the target', async () => {
    const { call, own } = await onTheTuck()
    const { id } = ((await call('get', '/api/plan')).body as { id: number; exerciseId: number }[]).find(({ exerciseId }) => exerciseId === own[tuck])!
    await call('put', `/api/plan/${id}`, { weekday: 4, exerciseId: own[tuck], sets: '3', reps: '12–20 s', notes: '', optional: false })
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: null, to: [], upTo: 20 })
    await call('put', `/api/days/2026-12-11/extras/${own[tuck]}`)
    expect(await skillOn(call, '2026-12-11', own[tuck])).toMatchObject({ standing: 'ready', upTo: 15 })
  })

  test('the goal reached by something else, not on the day: its easier steps lead nowhere, and the goal names what is left', async () => {
    const { call } = await setUp()
    await call('put', '/api/plans/1', { startsOn: '2026-11-02' })
    const own = await addFromLibrary(call, 'scapular-pull-up', 'pull-up', 'weighted-pull-up', 'bar-muscle-up', 'back-lever')
    await planOn(call, 4, own['scapular-pull-up'], { reps: '5–8' })
    await planOn(call, 4, own['pull-up'], { reps: '5–8' })
    await call('put', '/api/skills/pull-up/followed')
    for (const date of ['2026-11-30', '2026-12-03']) await logSets(call, date, own['scapular-pull-up'], [8, 8, 8])
    expect(await skillOn(call, next, own['scapular-pull-up'])).toMatchObject({ standing: null, goalReached: false }) // (the pull-up is planned)
    await logSets(call, '2026-12-01', own['bar-muscle-up'], [1])
    expect(await skillOn(call, next, own['scapular-pull-up'])).toMatchObject({ standing: null, goalReached: true, next: [] })
    const left = (await skillOn(call, next, own['pull-up']))!.next
    expect(left).toEqual(['one-arm-pull-up', 'ring-muscle-up', 'front-lever', 'back-lever', 'human-flag'])
    await logSets(call, '2026-12-02', own['back-lever'], [5])
    expect((await skillOn(call, next, own['pull-up']))!.next).toEqual(left.filter((id) => id !== 'back-lever'))
    expect(await skillOn(call, '2026-12-24', own['scapular-pull-up'])).toMatchObject({ goalReached: false }) // 23 days later
  })

  test('nothing offers a step that is planned: on another day, from tomorrow on, or in the usual plan while on holiday', async () => {
    const { call, own } = await onTheTuck()
    await call('post', '/api/holidays', { startsOn: next, endsOn: '2026-12-13' }) // (its week still has the tuck)
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'ready' })
    await logSets(call, today, own[tuck], full)
    expect(await skillOn(call, today, own[tuck])).toMatchObject({ standing: 'ready' })
    await call('post', '/api/skills/front-lever/step', { to: advanced, from: tuck })
    expect(await skillOn(call, today, own[tuck])).toMatchObject({ standing: null, to: [], upTo: 15 }) // a plan from tomorrow on
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: null }) // on holiday
  })

  test('nor one that only the holiday the day lies in has', async () => {
    const { call, own } = await onTheTuck()
    const holiday = (await call('post', '/api/holidays', { startsOn: next, endsOn: '2026-12-13' })).body as { id: number }
    await planOn(call, 6, own[advanced], { planId: holiday.id })
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: null, to: [] })
    await call('put', `/api/holidays/${holiday.id}`, { startsOn: '2026-12-11', endsOn: '2026-12-13' })
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'ready' })
  })

  /** The advanced tuck in place of the tuck from 1 December, and the tuck again from the 3rd; too hard on both days. */
  async function upAndBack(call: Call, own: Record<string, number>) {
    for (const [startsOn, step] of [
      ['2026-12-01', advanced],
      ['2026-12-03', tuck],
    ]) {
      const { id } = (await call('post', '/api/plans', { startsOn })).body as { id: number }
      const entries = (await call('get', `/api/plan?plan=${id}`)).body as { id: number; exerciseId: number }[]
      const entry = entries.find(({ exerciseId }) => exerciseId === own[tuck] || exerciseId === own[advanced])!
      await call('put', `/api/plan/${entry.id}`, { weekday: 4, exerciseId: own[step], sets: '3', reps: '9–15 s', notes: '', optional: false })
    }
    for (const date of ['2026-12-01', '2026-12-02']) await logSets(call, date, own[advanced], [3, 3])
  }

  test('days of the next step are tries while it is not in the usual plan, and a failed move once it was', async () => {
    const { call, own } = await onTheTuck()
    for (const date of ['2026-12-01', '2026-12-02']) await logSets(call, date, own[advanced], [3, 3])
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'ready', upTo: 15 })
    await upAndBack(call, own)
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: null, upTo: 18 })
    const holiday = (await call('post', '/api/holidays', { startsOn: '2026-12-01', endsOn: '2026-12-02' })).body as { id: number }
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ upTo: 18 }) // a week of its own changes nothing of it
    await call('put', `/api/holidays/${holiday.id}/apart/${own[advanced]}`)
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'ready', upTo: 15 })
  })

  test('in the plan of a holiday only, its days are tries', async () => {
    const { call, own } = await onTheTuck()
    const holiday = (await call('post', '/api/holidays', { startsOn: '2026-12-01', endsOn: '2026-12-02' })).body as { id: number }
    for (const weekday of [2, 3]) await planOn(call, weekday, own[advanced], { planId: holiday.id })
    for (const date of ['2026-12-01', '2026-12-02']) await logSets(call, date, own[advanced], [3, 3])
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'ready', upTo: 15 })
  })

  test('kept apart on a holiday: its sessions go on from each other, and the usual ones from before', async () => {
    const { call, own } = await onTheTuck()
    const holiday = (await call('post', '/api/holidays', { startsOn: '2026-12-02', endsOn: '2026-12-04' })).body as { id: number }
    await call('put', `/api/holidays/${holiday.id}/apart/${own[tuck]}`)
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'once' }) // 30 November's
    expect(await skillOn(call, '2026-12-03', own[tuck])).toMatchObject({ standing: null }) // none kept apart before
    await logSets(call, '2026-12-02', own[tuck], full)
    expect(await skillOn(call, '2026-12-03', own[tuck])).toMatchObject({ standing: 'once' })
  })

  test('a step a holiday keeps apart is not led back to a goal reached at home', async () => {
    const { call } = await setUp()
    await call('put', '/api/plans/1', { startsOn: '2026-11-02' })
    const own = await addFromLibrary(call, 'scapular-pull-up', 'pull-up')
    await planOn(call, 4, own['scapular-pull-up'], { reps: '5–8' })
    await call('put', '/api/skills/pull-up/followed')
    const holiday = (await call('post', '/api/holidays', { startsOn: '2026-12-02', endsOn: '2026-12-13' })).body as { id: number }
    await call('put', `/api/holidays/${holiday.id}/apart/${own['scapular-pull-up']}`)
    for (const date of ['2026-12-03', '2026-12-05']) await logSets(call, date, own['scapular-pull-up'], [8, 8, 8])
    expect(await skillOn(call, next, own['scapular-pull-up'])).toMatchObject({ standing: 'ready', goalReached: false })
    await logSets(call, '2026-11-30', own['pull-up'], [8, 8, 8])
    expect(await skillOn(call, next, own['scapular-pull-up'])).toMatchObject({ standing: null, goalReached: true })
  })

  test('two exercises that are one step: each by its own sessions', async () => {
    const { call, own } = await onTheTuck()
    const rings = ((await call('post', `/api/exercises/${own[tuck]}/copy`, { name: 'Tuck on rings' })).body as { id: number }).id
    await planOn(call, 4, rings)
    expect(await skillOn(call, next, own[tuck])).toMatchObject({ standing: 'ready' })
    expect(await skillOn(call, next, rings)).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15, goalReached: false, next: [] })
  })

  test('back to the steps before: only those done before, whichever of the person’s exercises they were', async () => {
    const { call } = await onTheTuck()
    const more = await addFromLibrary(call, 'one-leg-front-lever', 'straddle-front-lever', 'front-lever')
    const rings = ((await call('post', `/api/exercises/${more['straddle-front-lever']}/copy`, { name: 'Straddle on rings' })).body as { id: number }).id
    await planOn(call, 2, more['front-lever'], { reps: '3–5 s' })
    for (const date of ['2026-12-01', '2026-12-04']) await logSets(call, date, more['front-lever'], [0])
    const both = ['one-leg-front-lever', 'straddle-front-lever']
    expect(await skillOn(call, '2026-12-08', more['front-lever'])).toMatchObject({ standing: 'back', to: both })
    await logSets(call, '2026-11-20', rings, [10])
    expect(await skillOn(call, '2026-12-08', more['front-lever'])).toMatchObject({ standing: 'back', to: ['straddle-front-lever'] })
  })

  test('without a step of a followed skill on the day no query but the setting’s; with one as many for many sessions', async () => {
    const { call, orm, own } = await onTheTuck()
    const queries = captureQueries(orm)
    const queriesOf = async () => {
      queries.length = 0
      await call('get', `/api/days/${next}`)
      return [...queries]
    }
    const few = (await queriesOf()).length
    for (let i = 1; i <= 12; i++) await logSets(call, addDays('2026-11-30', -2 * i), own[tuck], [9, 9])
    expect(await queriesOf()).toHaveLength(few)
    await call('delete', '/api/skills/front-lever/followed')
    const none = await queriesOf()
    await call('put', '/api/skills/wall-handstand/followed') // no step of it on the day
    expect(await queriesOf()).toHaveLength(none.length)
    expect(none.filter((query) => query.includes('user_settings'))).toHaveLength(2) // the request’s language, and the skills followed
    // The exercises that are its steps, their settings, sets, milestones, days and skips, and where they are planned.
    expect(few - none.length).toBe(7)
    // As many with every skill followed, and steps of several on the day.
    const steps = skills.map((skill) => skill.steps[0].exercise)
    const added = await addFromLibrary(call, ...steps)
    for (const id of Object.values(added)) await planOn(call, 4, id)
    for (const { id } of skills) await call('delete', `/api/skills/${id}/followed`)
    const unfollowed = (await queriesOf()).length
    for (const { id } of skills) await call('put', `/api/skills/${id}/followed`)
    expect((await queriesOf()).length - unfollowed).toBe(7)
    expect((await dayOn(call, next)).entries.filter(({ skill }) => skill).length).toBeGreaterThanOrEqual(skills.length)
  })
})
