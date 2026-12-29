// Moving to a step of a skill (POST /api/skills/:id/step): what it does to the plans, the week and the days before.
import type { Express } from 'express'
import request from 'supertest'
import { skillOf } from '../../shared/training/skills/graph.ts'
import type { SkillDetail, StepMoved, StepPreview } from '../../shared/training/skills/answers.ts'
import { send } from '../testing/requests.ts'
import { appWithoutLogin, describeDatabases, firstUserEm, type TestDatabase, testDatabase, testDatabases } from '../testing/test-databases.ts'
import { addFromLibrary, type Call, callsTo, logSets, planOn } from '../testing/training.ts'
import { Exercise, Plan, PlanEntry } from './entities.ts'
import { moveStep } from './skill-step.ts'

const today = '2026-12-07'
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T12:00:00`) }) // a Monday
})
afterEach(() => vi.useRealTimers())

const tuck = 'tuck-front-lever'
const advanced = 'advanced-tuck-front-lever'
const oneLeg = 'one-leg-front-lever'
const straddle = 'straddle-front-lever'

type Entry = { id: number; weekday: number; exerciseId: number; sets: string; reps: string; notes: string; optional: boolean; minutes: number | null }

/**
 * A person with a plan since 2 November: push-ups, tuck and squats on Mondays, tuck and push-ups on Thursdays. ids: of
 * their exercises, by library id.
 */
async function setUp(database: Pick<TestDatabase, 'open'> = { open: testDatabase }) {
  const { orm } = await database.open()
  const app = appWithoutLogin(orm)
  const call = callsTo(app)
  await call('put', '/api/plans/1', { startsOn: '2026-11-02', note: 'Winter' })
  const ids = await addFromLibrary(call, tuck, 'push-up', 'back-squat')
  await planOn(call, 1, ids['push-up'], { reps: '8–12' })
  await planOn(call, 1, ids[tuck], { sets: '3–4', notes: 'Slowly', optional: true, minutes: 12 })
  await planOn(call, 1, ids['back-squat'], { reps: '5' })
  await planOn(call, 4, ids[tuck])
  await planOn(call, 4, ids['push-up'], { reps: '8–12' })
  return { app, orm, call, ids }
}

const move = async (call: Call, body: object, skill = 'front-lever') => (await call('post', `/api/skills/${skill}/step`, body)).body as StepMoved
const plans = async (call: Call) => (await call('get', '/api/plans')).body as { id: number; startsOn: string; endsOn: string | null; note: string }[]
const starts = async (call: Call) => (await plans(call)).map(({ startsOn, note }) => [startsOn, note])
const entries = async (call: Call, planId: number) => (await call('get', `/api/plan?plan=${planId}`)).body as Entry[]
const exercises = async (call: Call) =>
  (await call('get', '/api/exercises')).body as { id: number; name: string; libraryId: string | null; archived: boolean }[]
/** A plan's week as [weekday, library id, sets, reps] in its order. */
async function week(call: Call, planId: number) {
  const own = await exercises(call)
  return (await entries(call, planId)).map(({ weekday, exerciseId, sets, reps }) => [weekday, own.find(({ id }) => id === exerciseId)!.libraryId, sets, reps])
}
/** Everything a move may change. */
const everything = async (call: Call) =>
  JSON.stringify([await plans(call), await exercises(call), ...(await Promise.all((await plans(call)).map(({ id }) => entries(call, id))))])
const asWas = [
  [1, 'push-up', '3', '8–12'],
  [1, tuck, '3–4', '9–15 s'],
  [1, 'back-squat', '3', '5'],
  [4, tuck, '3', '9–15 s'],
  [4, 'push-up', '3', '8–12'],
]
/** The week above with another step in place of the tuck. */
const weekWith = (step: string, reps: string) => asWas.map(([weekday, id, sets, was]) => (id === tuck ? [weekday, step, sets, reps] : [weekday, id, sets, was]))

describeDatabases(testDatabases)('a move on $name', (database) => {
  test('a new plan from today, with a note: every day of the step changes in its place, days before stay', async () => {
    const { call, ids } = await setUp(database)
    await logSets(call, '2026-11-30', ids[tuck], [15, 15, 15])
    const [before] = [(await call('get', '/api/days/2026-11-30')).body]
    const moved = await move(call, { to: advanced, from: tuck })
    const own = (await exercises(call)).find(({ libraryId }) => libraryId === advanced)!
    expect(own.name).toBe('Advanced tuck front lever')
    expect(moved).toEqual({ exerciseId: own.id, planId: 2, startsOn: today, holidayUntil: null })
    expect(await plans(call)).toEqual([
      { id: 1, startsOn: '2026-11-02', endsOn: '2026-12-06', note: 'Winter' },
      { id: 2, startsOn: today, endsOn: null, note: 'Front lever: Advanced tuck front lever' },
    ])
    expect(await week(call, 1)).toEqual(asWas)
    expect(await week(call, 2)).toEqual(weekWith(advanced, '8–12 s'))
    expect((await entries(call, 2))[1]).toMatchObject({ sets: '3–4', notes: 'Slowly', optional: true, minutes: null })
    expect((await call('get', '/api/days/2026-11-30')).body).toEqual(before)
  })

  test('onto days of its own: at the end of each, with the target’s sets', async () => {
    const { call } = await setUp(database)
    const moved = await move(call, { to: 'wall-walk', weekdays: [4, 6, 4] }, 'wall-handstand')
    expect(moved).toMatchObject({ planId: 2, startsOn: today })
    expect(await week(call, 2)).toEqual([...asWas, [4, 'wall-walk', '3', '3–5'], [6, 'wall-walk', '3', '3–5']])
    expect((await entries(call, 2)).at(-1)).toMatchObject({ notes: '', optional: false, minutes: null })
    expect((await starts(call))[1]).toEqual([today, 'Chest-to-wall handstand: Wall walk'])
  })

  test('something that fails halfway leaves all as it was: no plan, no exercise, no entry', async () => {
    const { call, orm } = await setUp(database)
    const before = await everything(call)
    const skill = skillOf('front-lever')!
    const em = await firstUserEm(orm)
    // (A weekday the route would refuse: the database does, once Monday's entry is in the new plan.)
    await expect(moveStep(em, skill, { to: skill.steps[1], weekdays: [1, 9] })).rejects.toThrow(/plan_entries_weekday_check/)
    expect(await everything(call)).toBe(before)
    const rows = (await firstUserEm(orm)).fork()
    expect([await rows.count(Plan), await rows.count(PlanEntry), await rows.count(Exercise)]).toEqual([1, 5, 3])
  })
})

describe('when it starts', () => {
  test('tomorrow, when sets of the old step are logged today', async () => {
    const { call, ids } = await setUp()
    await logSets(call, today, ids[tuck], [15, 15, 15])
    const before = (await call('get', `/api/days/${today}`)).body
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 2, startsOn: '2026-12-08' })
    expect(await starts(call)).toEqual([
      ['2026-11-02', 'Winter'],
      ['2026-12-08', 'Front lever: Advanced tuck front lever'],
    ])
    expect((await call('get', `/api/days/${today}`)).body).toEqual(before)
    // The skill's page has the new step already.
    expect((await call('get', '/api/skills/front-lever')).body).toMatchObject({ step: advanced })
  })

  test('today, when its sets today were taken back, or are another step’s', async () => {
    const { call, ids } = await setUp()
    await call('put', `/api/days/${today}/exercises/${ids[tuck]}`, { setsDone: 0 })
    await logSets(call, today, ids['push-up'], [12])
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ startsOn: today })
  })

  test('tomorrow too, when the old step is skipped today, or another is done instead of it; today again once that is taken back', async () => {
    const { call, ids } = await setUp()
    const day = `/api/days/${today}/exercises/${ids[tuck]}`
    const query = `to=${advanced}&from=${tuck}`
    const own = await addFromLibrary(call, 'pull-up')
    for (const left of [`${day}/skip`, `${day}/instead/${own['pull-up']}`]) {
      await call('put', left)
      expect(await preview(call, query)).toMatchObject({ replaces: true, startsOn: '2026-12-08' })
      await call('delete', left)
      expect(await preview(call, query)).toMatchObject({ replaces: true, startsOn: today })
    }
    await call('put', `${day}/skip`)
    const before = (await call('get', `/api/days/${today}`)).body
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 2, startsOn: '2026-12-08' })
    expect((await call('get', `/api/days/${today}`)).body).toEqual(before)
  })

  test('back on the day of a move that starts tomorrow: the plan from tomorrow is changed back, no other made', async () => {
    const { call, ids } = await setUp()
    await logSets(call, today, ids[tuck], [15, 15, 15])
    await move(call, { to: advanced, from: tuck })
    expect(await move(call, { to: tuck, from: advanced })).toEqual({ exerciseId: ids[tuck], planId: 1, startsOn: today, holidayUntil: null })
    expect(await starts(call)).toEqual([
      ['2026-11-02', 'Winter'],
      ['2026-12-08', 'Front lever: Tuck front lever'],
    ])
    expect(await week(call, 2)).toEqual(asWas)
  })

  test('on holiday: its week stays, and the answer says until when; the usual plan changes', async () => {
    const { call } = await setUp()
    const holiday = (await call('post', '/api/holidays', { startsOn: '2026-12-05', endsOn: '2026-12-13', note: 'Away' })).body as { id: number }
    const before = await entries(call, holiday.id)
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 3, startsOn: today, holidayUntil: '2026-12-13' })
    expect(await entries(call, holiday.id)).toEqual(before)
    expect(await week(call, 3)).toEqual(weekWith(advanced, '8–12 s'))
  })

  test('from tomorrow, a holiday that ends today is over, and one that starts tomorrow is on', async () => {
    const { call, ids } = await setUp()
    await logSets(call, today, ids[tuck], [15, 15, 15])
    await call('post', '/api/holidays', { startsOn: '2026-12-05', endsOn: today })
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ startsOn: '2026-12-08', holidayUntil: null })
    await call('post', '/api/holidays', { startsOn: '2026-12-08', endsOn: '2026-12-10' })
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ startsOn: '2026-12-08', holidayUntil: '2026-12-10' })
  })
})

describe('which plans change', () => {
  test('twice on one day: one new plan, its note replaced', async () => {
    const { call } = await setUp()
    await move(call, { to: advanced, from: tuck })
    expect(await move(call, { to: straddle, from: advanced })).toMatchObject({ planId: 2, startsOn: today })
    expect(await starts(call)).toEqual([
      ['2026-11-02', 'Winter'],
      [today, 'Front lever: Straddle front lever'],
    ])
    expect(await week(call, 2)).toEqual(weekWith(straddle, '6–10 s'))
  })

  test('to the goal, the note is its name alone, not twice; and back it is the step’s again', async () => {
    const { call } = await setUp()
    await move(call, { to: 'front-lever', from: tuck })
    expect((await starts(call))[1]).toEqual([today, 'Front lever'])
    await move(call, { to: straddle, from: 'front-lever' })
    expect((await starts(call))[1]).toEqual([today, 'Front lever: Straddle front lever'])
  })

  test('the same request again: the same answer, nothing changed; the days after it too', async () => {
    const { call } = await setUp()
    const body = { to: advanced, from: tuck }
    const moved = await move(call, body)
    const after = await everything(call)
    expect(await move(call, body)).toEqual(moved)
    expect(await everything(call)).toBe(after)
    vi.setSystemTime(new Date('2026-12-09T12:00:00'))
    expect(await move(call, body)).toEqual({ ...moved, startsOn: '2026-12-09' })
    expect(await everything(call)).toBe(after)
  })

  test('the same request again names the same exercise, of two that are the step and planned', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, advanced)
    const rings = (await call('post', `/api/exercises/${own[advanced]}/copy`, { name: 'Advanced tuck on rings' })).body as { id: number }
    await planOn(call, 1, rings.id) // earlier in the week, but the later one of the two
    await planOn(call, 5, own[advanced])
    const body = { to: advanced, from: tuck }
    const moved = await move(call, body)
    expect(moved.exerciseId).toBe(own[advanced])
    expect(await move(call, body)).toEqual(moved)
  })

  test('the same days again: nothing changed, no plan made on a later day either', async () => {
    const { call } = await setUp()
    const body = { to: advanced, weekdays: [2, 5] }
    const moved = await move(call, body)
    const after = await everything(call)
    vi.setSystemTime(new Date('2026-12-09T12:00:00'))
    expect(await move(call, body)).toEqual({ ...moved, startsOn: '2026-12-09' })
    expect(await everything(call)).toBe(after)
  })

  test('a note of the person’s own stays: of a plan that starts today, of a later one', async () => {
    const { call } = await setUp()
    await call('post', '/api/plans', { startsOn: today, note: 'My block' })
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 2, startsOn: today })
    await call('put', '/api/plans/2', { note: 'Front lever: Advanced tuck front lever, slowly' })
    await move(call, { to: straddle, from: advanced })
    expect(await starts(call)).toEqual([
      ['2026-11-02', 'Winter'],
      [today, 'Front lever: Advanced tuck front lever, slowly'],
    ])
    expect(await week(call, 1)).toEqual(asWas)
  })

  test('a later plan is there: a new one starts before it, and the later one changes too', async () => {
    const { call } = await setUp()
    await call('post', '/api/plans', { startsOn: '2027-01-04', note: 'January' })
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 3, startsOn: today })
    expect(await plans(call)).toEqual([
      { id: 1, startsOn: '2026-11-02', endsOn: '2026-12-06', note: 'Winter' },
      { id: 3, startsOn: today, endsOn: '2027-01-03', note: 'Front lever: Advanced tuck front lever' },
      { id: 2, startsOn: '2027-01-04', endsOn: null, note: 'January' },
    ])
    expect(await week(call, 1)).toEqual(asWas)
    for (const id of [2, 3]) expect(await week(call, id)).toEqual(weekWith(advanced, '8–12 s'))
  })

  test('with a later plan too, one that starts tomorrow leaves today as it was', async () => {
    const { call, ids } = await setUp()
    await call('post', '/api/plans', { startsOn: '2027-01-04', note: 'January' })
    await logSets(call, today, ids[tuck], [15, 15, 15])
    const before = (await call('get', `/api/days/${today}`)).body
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ startsOn: '2026-12-08' })
    expect((await starts(call)).map(([startsOn]) => startsOn)).toEqual(['2026-11-02', '2026-12-08', '2027-01-04'])
    expect((await call('get', `/api/days/${today}`)).body).toEqual(before)
  })

  test.each<[string, object]>([
    ['in place of the old step', { to: 'elevated-pike-push-up', from: 'pike-push-up' }],
    ['onto days', { to: 'elevated-pike-push-up', weekdays: [1, 3] }],
  ])('a second skill moved after a move that starts tomorrow, %s: the days before stay', async (_, body) => {
    const { call, ids } = await setUp()
    const own = await addFromLibrary(call, 'pike-push-up')
    await planOn(call, 1, own['pike-push-up'], { reps: '5–8' })
    await logSets(call, '2026-11-30', own['pike-push-up'], [8, 8, 8])
    await logSets(call, today, ids[tuck], [15, 15, 15])
    const before = (await call('get', '/api/days/2026-11-30')).body
    await move(call, { to: advanced, from: tuck }) // from tomorrow on
    expect(await move(call, body, 'handstand-push-up')).toMatchObject({ planId: 3, startsOn: today })
    expect((await call('get', '/api/days/2026-11-30')).body).toEqual(before)
    expect(await starts(call)).toEqual([
      ['2026-11-02', 'Winter'],
      [today, 'Handstand push-up: Elevated pike push-up'],
      ['2026-12-08', 'Front lever: Advanced tuck front lever'],
    ])
    const steps = async (planId: number) => (await week(call, planId)).map(([, id]) => id)
    expect(await steps(1)).toEqual(expect.not.arrayContaining(['elevated-pike-push-up']))
    for (const [planId, step] of [
      [3, tuck],
      [2, advanced],
    ] as const)
      expect(await steps(planId)).toEqual(expect.arrayContaining([step, 'elevated-pike-push-up']))
    // And back the same evening: no plan more, each week as it was before this move.
    if (!('from' in body)) return
    await move(call, { to: 'pike-push-up', from: 'elevated-pike-push-up' }, 'handstand-push-up')
    expect(await starts(call)).toHaveLength(3)
    expect(await week(call, 3)).toEqual(await week(call, 1))
  })

  test('the first plan of all, when it starts today, is changed where it is: no plan can start on that day besides it', async () => {
    const { call } = await setUp()
    await call('put', '/api/plans/1', { startsOn: today })
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 1, startsOn: today })
    expect(await starts(call)).toEqual([[today, 'Winter']])
  })

  test('a plan the move changes nothing in keeps its note, also one another move gave it', async () => {
    const { call, ids } = await setUp()
    const note = 'Front lever: Tuck front lever'
    await call('post', '/api/plans', { startsOn: '2027-01-04', note })
    for (const { id, exerciseId } of await entries(call, 2)) if (exerciseId === ids[tuck]) await call('delete', `/api/plan/${id}`)
    await move(call, { to: advanced, from: tuck })
    expect(await starts(call)).toEqual([
      ['2026-11-02', 'Winter'],
      [today, 'Front lever: Advanced tuck front lever'],
      ['2027-01-04', note],
    ])
  })

  test('planned only in a later plan: only that one changes, from its start', async () => {
    const { call, ids } = await setUp()
    await call('post', '/api/plans', { startsOn: '2027-01-04', note: 'January' })
    for (const { id, exerciseId } of await entries(call, 1)) if (exerciseId === ids[tuck]) await call('delete', `/api/plan/${id}`)
    const before = await entries(call, 1)
    expect(await move(call, { to: advanced, from: tuck })).toMatchObject({ planId: 2, startsOn: '2027-01-04' })
    expect(await entries(call, 1)).toEqual(before)
    expect(await week(call, 2)).toEqual(weekWith(advanced, '8–12 s'))
  })

  test('a plan of before stays as its days were planned', async () => {
    const { call } = await setUp()
    await call('post', '/api/plans', { startsOn: '2026-12-01', note: '' })
    await move(call, { to: advanced, from: tuck })
    expect((await starts(call)).map(([startsOn]) => startsOn)).toEqual(['2026-11-02', '2026-12-01', today])
    for (const id of [1, 2]) expect(await week(call, id)).toEqual(asWas)
  })
})

describe('the steps', () => {
  test('either of two: one leg or straddle, and back from the last to each', async () => {
    for (const [step, reps] of [
      [oneLeg, '6–10 s'],
      [straddle, '6–10 s'],
    ]) {
      const { call } = await setUp()
      await move(call, { to: advanced, from: tuck })
      await move(call, { to: step, from: advanced })
      expect(await week(call, 2)).toEqual(weekWith(step, reps))
      await move(call, { to: 'front-lever', from: step })
      expect(await week(call, 2)).toEqual(weekWith('front-lever', '3–5 s'))
      await move(call, { to: step, from: 'front-lever' })
      expect(await week(call, 2)).toEqual(weekWith(step, reps))
    }
  })

  test('on a day that has the new step already the old one goes', async () => {
    const { call, ids } = await setUp()
    const own = await addFromLibrary(call, advanced)
    await planOn(call, 4, own[advanced], { reps: '10 s', sets: '5' })
    await move(call, { to: advanced, from: tuck })
    expect(await week(call, 2)).toEqual([
      [1, 'push-up', '3', '8–12'],
      [1, advanced, '3–4', '8–12 s'],
      [1, 'back-squat', '3', '5'],
      [4, 'push-up', '3', '8–12'],
      [4, advanced, '5', '10 s'],
    ])
    await call('delete', `/api/exercises/${ids['push-up']}`)
    // Onto days, one of which has it: only the other gets one.
    await move(call, { to: advanced, weekdays: [1, 2] })
    expect((await week(call, 2)).map(([weekday, id]) => [weekday, id])).toEqual([
      [1, advanced],
      [1, 'back-squat'],
      [2, advanced],
      [4, advanced],
    ])
  })

  test('archived before: restored, not added again', async () => {
    const { call } = await setUp()
    const own = await addFromLibrary(call, advanced)
    const archived = (await exercises(call)).find(({ id }) => id === own[advanced])!
    await call('put', `/api/exercises/${archived.id}`, { ...archived, archived: true })
    expect((await move(call, { to: advanced, from: tuck })).exerciseId).toBe(archived.id)
    expect((await exercises(call)).filter(({ libraryId }) => libraryId === advanced)).toMatchObject([{ id: archived.id, archived: false }])
  })

  test('there by its name only, archived too: linked, so that the app knows it for the step', async () => {
    const { call } = await setUp()
    const named = (await call('post', '/api/exercises', { name: 'Advanced tuck front lever', groupIds: [] })).body as { id: number }
    await call('put', `/api/exercises/${named.id}`, { ...named, archived: true })
    expect((await move(call, { to: advanced, from: tuck })).exerciseId).toBe(named.id)
    expect((await exercises(call)).find(({ id }) => id === named.id)).toMatchObject({ libraryId: advanced, archived: false })
    expect(await week(call, 2)).toEqual(weekWith(advanced, '8–12 s'))
  })

  test('two exercises that are the step: the one the skill’s page shows, and both of the old one go', async () => {
    const { call, ids } = await setUp()
    const own = await addFromLibrary(call, advanced)
    const copyOf = async (id: number, name: string) => ((await call('post', `/api/exercises/${id}/copy`, { name })).body as { id: number }).id
    const rings = await copyOf(own[advanced], 'Advanced tuck on rings')
    const tuckOnRings = await copyOf(ids[tuck], 'Tuck on rings')
    await planOn(call, 6, tuckOnRings)
    await planOn(call, 4, tuckOnRings) // on a day with the other: one of the new step there
    await planOn(call, 2, rings)
    const shown = ((await call('get', '/api/skills/front-lever')).body as SkillDetail).steps[1].exerciseId
    expect(shown).toBe(rings) // planned already
    expect((await move(call, { to: advanced, from: tuck })).exerciseId).toBe(rings)
    expect((await entries(call, 2)).filter(({ exerciseId }) => exerciseId === rings).map(({ weekday }) => weekday)).toEqual([1, 2, 4, 6])
    expect((await entries(call, 2)).some(({ exerciseId }) => [ids[tuck], tuckOnRings].includes(exerciseId))).toBe(false)
  })

  test('in the language asked in', async () => {
    const { app, call } = await setUp()
    const inGerman = (body: object) => request(app).post('/api/skills/handstand-push-up/step').set('Accept-Language', 'de').send(body)
    await inGerman({ to: 'negative-handstand-push-up', weekdays: [2] }).expect(200)
    expect((await starts(call))[1]).toEqual([today, 'Handstand-Liegestütz: Negativer Handstand-Liegestütz'])
    expect((await inGerman({ to: 'elevated-pike-push-up', from: 'pike-push-up' }).expect(409)).body.error).toMatch(/^Weder .* noch .* deinem Plan/)
  })
})

/** What moving would do, asked twice; asking changes nothing. */
async function preview(call: Call, query: string, skill = 'front-lever') {
  const before = await everything(call)
  const ask = async () => (await call('get', `/api/skills/${skill}/step?${query}`)).body as StepPreview
  const answer = await ask()
  expect(await ask()).toEqual(answer)
  expect(await everything(call)).toBe(before)
  return answer
}

describe('what a move would do, asked before (GET)', () => {
  test('in place of a planned step: from when, and each day with its sets and the new reps', async () => {
    const { call, ids } = await setUp()
    const change = { reps: '8–12 s', isThere: false }
    const days = [
      { plan: null, weekday: 1, sets: '3–4', ...change },
      { plan: null, weekday: 4, sets: '3', ...change },
    ]
    const query = `to=${advanced}&from=${tuck}`
    expect(await preview(call, query)).toEqual({ replaces: true, startsOn: today, holidayUntil: null, days, taken: [] })
    // A later plan, that has the new step on Mondays already; sets logged today; a holiday from tomorrow on.
    const own = await addFromLibrary(call, advanced)
    await call('post', '/api/plans', { startsOn: '2027-01-04', note: 'January' })
    await call('post', '/api/plan', { planId: 2, weekday: 1, exerciseId: own[advanced], sets: '5', reps: '6 s', notes: '' })
    await logSets(call, today, ids[tuck], [15, 15, 15])
    await call('post', '/api/holidays', { startsOn: '2026-12-08', endsOn: '2026-12-10' })
    expect(await preview(call, query)).toEqual({
      replaces: true,
      startsOn: '2026-12-08',
      holidayUntil: '2026-12-10',
      days: [...days, { plan: '2027-01-04', weekday: 1, sets: '5', reps: '6 s', isThere: true }, { plan: '2027-01-04', weekday: 4, sets: '3', ...change }],
      taken: [],
    })
  })

  test('nothing to take the place of: the days that have the step already; from when goes by the days’ move, not by the old step', async () => {
    const { call, ids } = await setUp()
    const none = { replaces: false, startsOn: today, holidayUntil: null, days: [], taken: [] }
    for (const query of [`to=${advanced}`, `to=${straddle}&from=${advanced}`]) expect(await preview(call, query)).toEqual(none)
    expect(await preview(call, `to=${tuck}`)).toEqual({ ...none, taken: [1, 4] })
    await call('post', '/api/plans', { startsOn: '2027-01-04', note: 'January' })
    await call('post', '/api/plan', { planId: 2, weekday: 5, exerciseId: ids[tuck], sets: '3', reps: '9 s', notes: '' })
    expect(await preview(call, `to=${tuck}`)).toEqual({ ...none, taken: [1, 4] }) // (Friday still lacks it until January)
    await logSets(call, today, ids[tuck], [15])
    await move(call, { to: advanced, from: tuck })
    expect(await preview(call, `to=${advanced}&from=${tuck}`)).toEqual(none) // moved already: today's plan has it on no day
  })

  test('the new step there by its name only counts as there', async () => {
    const { call } = await setUp()
    const named = (await call('post', '/api/exercises', { name: 'Advanced tuck front lever', groupIds: [] })).body as { id: number }
    await planOn(call, 4, named.id, { sets: '2', reps: '5 s' })
    expect((await preview(call, `to=${advanced}&from=${tuck}`)).days).toMatchObject([
      { weekday: 1, isThere: false },
      { weekday: 4, sets: '2', reps: '5 s', isThere: true },
    ])
    expect((await preview(call, `to=${advanced}`)).taken).toEqual([4])
  })

  test('400 and 404 as the move', async () => {
    const { app } = await setUp()
    const refused = async (skill: string, query: string, status: number) =>
      (await send(app, 'get', `/api/skills/${skill}/step?${query}`, undefined, { status })).body.error as string
    for (const query of [
      '',
      `from=${tuck}`,
      `to=pull-up`,
      `to=${advanced}&from=pike-push-up`,
      `to=${advanced}&from=`,
      `to=${tuck}&from=${tuck}`,
      `to=${tuck}&to=${advanced}`,
    ])
      expect(await refused('front-lever', query, 400)).toMatch(/step/)
    expect(await refused('no-such-skill', `to=${tuck}`, 404)).toBe('There is no such skill.')
  })
})

describe('refused, and nothing changed', () => {
  const step = (app: Express, body: object, status: number, skill = 'front-lever') => send(app, 'post', `/api/skills/${skill}/step`, body, { status })

  test('400 for what is no move, 404 for no skill', async () => {
    const { app, call } = await setUp()
    const before = await everything(call)
    for (const body of [
      {},
      { to: 'pull-up', from: tuck }, // a need, no step
      { to: advanced, from: 'pike-push-up' }, // another skill's
      { to: tuck, from: tuck },
      { to: advanced },
      { to: advanced, from: tuck, weekdays: [1] },
      { to: advanced, weekdays: [] },
      { to: advanced, weekdays: [0] },
      { to: advanced, weekdays: [8] },
      { to: advanced, weekdays: [1.5] },
      { to: advanced, weekdays: ['1'] },
      { to: advanced, weekdays: 1 },
      { to: 7, from: tuck },
      { to: advanced, from: null, weekdays: null },
    ])
      await step(app, body, 400)
    await step(app, { to: advanced, from: tuck }, 404, 'no-such-skill')
    expect(await everything(call)).toBe(before)
  })

  test('409 when neither step is planned, also when only a holiday or an ended plan has the old one', async () => {
    const { app, call } = await setUp()
    const refused = (await step(app, { to: straddle, from: advanced }, 409)).body
    expect(refused).toEqual({
      error: 'Neither Advanced tuck front lever nor Straddle front lever is in your plan. Choose the days for Straddle front lever.',
    })
    await call('post', '/api/holidays', { startsOn: today, endsOn: '2026-12-13' }) // with the tuck
    await call('post', '/api/plans', { startsOn: '2026-12-02', note: '' })
    const newest = (await plans(call)).at(-1)!
    for (const { id } of await entries(call, newest.id)) await call('delete', `/api/plan/${id}`)
    const before = await everything(call)
    await step(app, { to: advanced, from: tuck }, 409)
    expect(await everything(call)).toBe(before)
  })
})
