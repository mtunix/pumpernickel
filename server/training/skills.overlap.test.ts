// Requests about the skills at the same moment: two moves, or two skills followed, end as if one had come after the
// other (inTurn, server/platform/owner.ts).
//
// Only a PostgreSQL server runs two transactions at once: SQLite and PGlite have one connection, and one transaction
// after another. So the tests of what comes out run with TEST_DATABASE_URL=postgres://… only, as CI runs them; without
// the lock each of them failed there at the first tries. What every run can see is that the lock is asked for first.
import type { Express } from 'express'
import request from 'supertest'
import { localDate } from '../../shared/dates.ts'
import { skills } from '../../shared/training/skills/skills.ts'
import type { SkillSummary } from '../../shared/training/skills/answers.ts'
import { appWithoutLogin, captureQueries, describeDatabases, testDatabase, testDatabases } from '../testing/test-databases.ts'
import type { Method } from '../testing/requests.ts'
import { addFromLibrary, type Call, callsTo, planOn } from '../testing/training.ts'

const [tuck, advanced] = ['tuck-front-lever', 'advanced-tuck-front-lever']
const [pike, elevated] = ['pike-push-up', 'elevated-pike-push-up']

/** A person with the tuck and the pike push-up planned on Mondays, in a plan that started long ago, or today. */
async function setUp({ open = testDatabase, startsOn = '2026-01-05' } = {}) {
  const { orm } = await open()
  const app = appWithoutLogin(orm)
  const call = callsTo(app)
  await call('put', '/api/plans/1', { startsOn })
  const own = await addFromLibrary(call, tuck, pike)
  for (const step of [tuck, pike]) await planOn(call, 1, own[step])
  return { orm, app, call }
}

const move = async (call: Call, skill: string, body: object) => (await call('post', `/api/skills/${skill}/step`, body)).body as object
const plans = async (call: Call) => (await call('get', '/api/plans')).body as { id: number }[]
/** The status of a request that may also be refused. */
const statusOf = async (app: Express, method: Method, path: string, body: object) =>
  (await request(app)[method](path).set('Content-Type', 'application/json').send(body)).status
/** The library ids in the last plan, each entry's, in the week's order. */
async function lastWeek(call: Call) {
  const own = (await call('get', '/api/exercises')).body as { id: number; libraryId: string }[]
  const entries = (await call('get', `/api/plan?plan=${(await plans(call)).at(-1)!.id}`)).body as { weekday: number; exerciseId: number }[]
  return entries.map(({ weekday, exerciseId }) => `${weekday} ${own.find(({ id }) => id === exerciseId)!.libraryId}`)
}

describeDatabases(testDatabases)('on $name', (database) => {
  test('a move and a follow lock the person’s row before anything else, on PostgreSQL only', async () => {
    const { orm, call } = await setUp({ open: () => database.open() })
    const queries = captureQueries(orm)
    for (const ask of [
      () => move(call, 'front-lever', { to: advanced, from: tuck }),
      () => call('put', '/api/skills/front-lever/followed'),
      () => call('delete', '/api/skills/front-lever/followed'),
    ]) {
      queries.length = 0
      await ask()
      const begin = queries.findIndex((query) => query.includes('begin'))
      expect(begin).toBeGreaterThanOrEqual(0)
      expect(queries[begin + 1].includes('select id from users where id = ? for no key update')).toBe(database.kind === 'postgres')
    }
  })
})

// Each test 10 times, each time in a database emptied for it, whose connections are closed before the next (as one test
// with a loop they would all stay open until its end, more than the server lends out).
describe.runIf(/^postgres/.test(process.env.TEST_DATABASE_URL ?? ''))('at the same moment, on a PostgreSQL server', { repeats: 9 }, () => {
  test('the same move twice: the same answer to both, made once', async () => {
    const { call } = await setUp()
    const body = { to: advanced, from: tuck }
    const [first, second] = await Promise.all([move(call, 'front-lever', body), move(call, 'front-lever', body)])
    expect(second).toEqual(first)
    expect(await plans(call)).toHaveLength(2)
    expect(await lastWeek(call)).toEqual([`1 ${advanced}`, `1 ${pike}`])
  })

  test('two skills moved: both are, in one new plan', async () => {
    const { call } = await setUp()
    await Promise.all([move(call, 'front-lever', { to: advanced, from: tuck }), move(call, 'handstand-push-up', { to: elevated, from: pike })])
    expect(await plans(call)).toHaveLength(2)
    expect(await lastWeek(call)).toEqual([`1 ${advanced}`, `1 ${elevated}`])
  })

  // (In a plan that starts today: where it is split, the database refuses the second copy anyway.)
  test('a step put on the same days twice: once on each', async () => {
    const { call } = await setUp({ startsOn: localDate() })
    const body = { to: advanced, weekdays: [2, 4] }
    await Promise.all([move(call, 'front-lever', body), move(call, 'front-lever', body)])
    expect(await lastWeek(call)).toEqual([`1 ${tuck}`, `1 ${pike}`, `2 ${advanced}`, `4 ${advanced}`])
  })

  // The next two: the lock lets the other request's rows name the person meanwhile (a foreign key's check), or each of
  // the two would wait for the other.
  test('the same move to an archived step twice, and a change of that exercise: all are done', async () => {
    const { app, call } = await setUp()
    const own = await addFromLibrary(call, advanced)
    const exercise = { name: 'Advanced tuck', groupIds: [1], measure: 'seconds', archived: false }
    const path = `/api/exercises/${own[advanced]}`
    await call('put', path, { ...exercise, archived: true })
    const step = () => statusOf(app, 'post', '/api/skills/front-lever/step', { to: advanced, from: tuck })
    expect(await Promise.all([step(), step(), statusOf(app, 'put', path, exercise)])).toEqual([200, 200, 200])
    expect(await lastWeek(call)).toEqual([`1 ${advanced}`, `1 ${pike}`])
  })

  test('a move and a new plan for the same day: one of them may be refused, none fails', async () => {
    const { app, call } = await setUp()
    const [moved, planned] = await Promise.all([
      statusOf(app, 'post', '/api/skills/front-lever/step', { to: advanced, from: tuck }),
      statusOf(app, 'post', '/api/plans', { startsOn: localDate(), note: '' }),
    ])
    expect([200, 400, 409]).toContain(moved)
    expect([201, 400, 409]).toContain(planned)
    expect(await plans(call)).toHaveLength(2)
    expect(await lastWeek(call)).toEqual([`1 ${moved === 200 ? advanced : tuck}`, `1 ${pike}`])
  })

  test('every skill followed: all are', async () => {
    const { call } = await setUp()
    await Promise.all(skills.map(({ id }) => call('put', `/api/skills/${id}/followed`)))
    const list = (await call('get', '/api/skills')).body as SkillSummary[]
    expect(list.filter(({ followed }) => followed)).toHaveLength(skills.length)
  })
})
