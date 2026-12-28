// What only the app without a server does (app.ts), as it runs in the browser: one request at a time on one connection.
// (That its answers are the server's: same.test.ts.)
import { ContextStandIn } from './turns.ts'
import { inTime } from './testing/on-disk.ts'
import { openStandalone } from './testing/open.ts'

const json = { 'content-type': 'application/json', 'accept-language': 'en-GB' }
type Opened = Awaited<ReturnType<typeof openStandalone>>
const ask = async ({ app }: Pick<Opened, 'app'>, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const answer = await app.answer({ method, url, headers: { ...json, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: answer.status, body: answer.body ? JSON.parse(answer.body) : answer.body }
}

test('the ORM keeps the request in the stand-in, as in a browser', async () => {
  await openStandalone()
  const { RequestContext } = await import('@mikro-orm/core')
  // Else these tests and same.test.ts would run on Node's AsyncLocalStorage, and prove nothing about turns.ts.
  expect((RequestContext as unknown as { storage: unknown }).storage).toBeInstanceOf(ContextStandIn)
})

test('requests sent at once are answered one after the other, each with its own language', async () => {
  const opened = await openStandalone()
  const answers = await Promise.all(
    ['de-DE', 'en-GB', 'de-DE', 'en-GB'].map((language, i) =>
      ask(opened, 'POST', '/api/groups', { name: i % 2 ? '' : `Group ${i}` }, { 'accept-language': language }),
    ),
  )
  expect(answers.map(({ status }) => status)).toEqual([201, 400, 201, 400])
  const [german, english] = await Promise.all(
    ['de-DE', 'en-GB'].map((language) => ask(opened, 'POST', '/api/groups', { name: '' }, { 'accept-language': language })),
  )
  expect(german.body.error).not.toBe(english.body.error)
  expect((await ask(opened, 'GET', '/api/groups')).body.map(({ name }: { name: string }) => name)).toEqual(['Group 0', 'Group 2'])
})

test('a write that fails halfway leaves nothing, and the next request is answered', async () => {
  const opened = await openStandalone()
  const { body: food } = await ask(opened, 'POST', '/api/your-foods', { name: 'Oats', unit: 'g', nutrients: { kcal: 370 } })
  // The recipe's second table refuses every row, so its transaction fails after the first was written.
  await opened.orm.em.getConnection().execute("create trigger full before insert on recipe_ingredients begin select raise(abort, 'the disk is full'); end")
  const recipe = { name: 'Porridge', servings: 2, ingredients: [{ foodId: food.foodId, amount: 80 }] }
  const [failed, read] = await Promise.all([ask(opened, 'POST', '/api/recipes', recipe), ask(opened, 'GET', '/api/recipes')])
  expect(failed).toEqual({ status: 500, body: { error: expect.any(String) } })
  expect(failed.body.error).not.toContain('disk') // the app's words, not the database's
  expect(read).toEqual({ status: 200, body: [] })
  await opened.orm.em.getConnection().execute('drop trigger full')
  expect((await ask(opened, 'POST', '/api/recipes', recipe)).status).toBe(201)
})

describe('a change and its Idempotency-Key are one transaction', () => {
  const groups = async (opened: Opened) => (await ask(opened, 'GET', '/api/groups')).body.map(({ name }: { name: string }) => name)

  test('a worker that ends before the key is stored has not made the change either', async () => {
    const opened = await openStandalone()
    // (The key's table refusing it stands in for the worker ending there.)
    await opened.orm.em.getConnection().execute("create trigger ended before insert on idempotency_keys begin select raise(abort, 'the end'); end")
    const add = () => ask(opened, 'POST', '/api/groups', { name: 'Once' }, { 'idempotency-key': 'k1' })
    expect((await add()).status).toBe(500)
    expect(await groups(opened)).toEqual([])
    await opened.orm.em.getConnection().execute('drop trigger ended')
    expect((await add()).status).toBe(201)
    expect(await groups(opened)).toEqual(['Once'])
  })

  test('a change that could not be written down is answered as failed', async () => {
    const opened = await openStandalone()
    const connection = opened.orm.em.getConnection()
    vi.spyOn(connection, 'commit').mockImplementationOnce(async (transaction) => {
      await connection.rollback(transaction)
      throw new Error('the disk is full')
    })
    expect((await ask(opened, 'POST', '/api/groups', { name: 'Lost' })).status).toBe(500)
    expect(await groups(opened)).toEqual([])
    expect((await ask(opened, 'POST', '/api/groups', { name: 'Kept' })).status).toBe(201)
  })

  test.each(['disk I/O error', 'SQLITE_FULL: sqlite3 result code 13: database or disk is full'])(
    'no room left (%s): it says that this was not saved, and what to do',
    async (message) => {
      const opened = await openStandalone()
      vi.spyOn(opened.orm.em.getConnection(), 'commit').mockRejectedValueOnce(new Error(message))
      expect(await ask(opened, 'POST', '/api/groups', { name: 'Lost' })).toEqual({
        status: 500,
        body: { error: expect.stringMatching(/not saved: .*no room.*Free up some space/) },
      })
      expect(await inTime(groups(opened), 'the next request')).toEqual([])
      expect((await ask(opened, 'POST', '/api/groups', { name: 'Kept' })).status).toBe(201)
    },
  )

  test('what others write while it asks Open Food Facts is not part of it', async () => {
    let answer!: (response: Response) => void
    const sent = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
    const opened = await openStandalone({ fetch: sent as typeof fetch })
    const logged = ask(opened, 'POST', '/api/days/2026-12-01/diary', { meal: 'snacks', refId: 'off:4000000000010', amount: 100 })
    await vi.waitFor(() => expect(sent).toHaveBeenCalled())
    expect((await ask(opened, 'POST', '/api/groups', { name: 'Meanwhile' })).status).toBe(201)
    answer(Response.json({ status: 0 }, { status: 404 }))
    expect((await logged).status).toBeGreaterThanOrEqual(400) // refused, and undone alone
    expect(await groups(opened)).toEqual(['Meanwhile'])
  })
})

test('a request that throws is answered and logged, and the next one too', async () => {
  const log = vi.fn()
  const opened = await openStandalone({ log })
  await opened.orm.em.getConnection().execute('alter table muscle_groups rename to elsewhere')
  const [failed, health] = await Promise.all([ask(opened, 'GET', '/api/groups'), ask(opened, 'GET', '/api/health')])
  expect(failed).toEqual({ status: 500, body: { error: expect.stringContaining('Nothing was changed') } })
  expect(log.mock.calls.join('\n')).toContain('GET /api/groups')
  expect(health).toEqual({ status: 200, body: { ok: true, version: 'test' } })
})

test('a database without its person answers with a fault, not never', async () => {
  const opened = await openStandalone()
  await opened.orm.em.getConnection().execute("update users set role = 'member'")
  expect((await ask(opened, 'GET', '/api/groups')).status).toBe(500)
})

test('what only a server has is not there: 404 in JSON', async () => {
  const opened = await openStandalone()
  for (const [method, url] of [
    ['GET', '/api/auth/sessions'],
    ['POST', '/api/import/ont'],
    ['GET', '/api/reminders'],
    ['POST', '/api/foods/import'],
  ])
    expect(await ask(opened, method, url)).toEqual({ status: 404, body: { error: expect.any(String) } })
})

test('while Open Food Facts is asked, other requests are answered', async () => {
  let answer!: (response: Response) => void
  const sent = vi.fn((_url: string | URL | Request, _init?: RequestInit) => new Promise<Response>((resolve) => (answer = resolve)))
  const opened = await openStandalone({ fetch: sent as typeof fetch })
  const lookup = ask(opened, 'GET', '/api/foods/barcode/4000000000010')
  await vi.waitFor(() => expect(sent).toHaveBeenCalled())
  expect((await ask(opened, 'POST', '/api/groups', { name: 'Meanwhile' })).status).toBe(201)
  expect(new Headers(sent.mock.calls[0][1]?.headers).has('User-Agent')).toBe(false) // (a browser would ask OFF first whether it may)
  answer(Response.json({ status: 0 }, { status: 404 }))
  expect((await lookup).status).toBe(404)
})

test('housekeeping: days that are over count as complete, as on a server', async () => {
  const opened = await openStandalone()
  await ask(opened, 'POST', '/api/days/2026-12-01/diary', { meal: 'snacks', quick: { name: 'cake', nutrients: { kcal: 300 } } })
  expect((await ask(opened, 'GET', '/api/days/2026-12-01/status')).body.complete).toBe(false)
  await opened.app.housekeeping()
  expect((await ask(opened, 'GET', '/api/days/2026-12-01/status')).body.complete).toBe(true)
})

test('keys over a week old go, but none of a change that may still be sent again', async () => {
  const opened = await openStandalone()
  const add = () => ask(opened, 'POST', '/api/groups', { name: 'Once' }, { 'idempotency-key': 'k1' })
  expect((await add()).status).toBe(201)
  await opened.orm.em.getConnection().execute("update idempotency_keys set created_at = '2020-01-01T00:00:00.000Z'")
  await opened.app.housekeeping()
  await opened.app.forgetKeys(['k1']) // (a page has a note of it: unanswered.ts)
  expect((await add()).status).toBe(201) // the stored answer
  await opened.app.forgetKeys([])
  expect((await add()).status).toBe(400) // the key is forgotten: a second group of that name
})

test('closing while a request asks Open Food Facts: it was not run either', async () => {
  let answer!: (response: Response) => void
  const sent = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
  const opened = await openStandalone({ fetch: sent as typeof fetch })
  const logged = ask(opened, 'POST', '/api/days/2026-12-01/diary', { meal: 'snacks', refId: 'off:4000000000010', amount: 100 })
  await vi.waitFor(() => expect(sent).toHaveBeenCalled())
  await opened.app.close(async () => opened.orm.close())
  answer(Response.json({ status: 0 }, { status: 404 }))
  await expect(logged).rejects.toMatchObject({ name: 'ClosedError' })
})

test('closing: what came before is answered, what comes after is refused and not run', async () => {
  const opened = await openStandalone()
  const release = vi.fn(async () => opened.orm.close())
  const [before, , after] = await Promise.allSettled([
    ask(opened, 'POST', '/api/groups', { name: 'In time' }),
    opened.app.close(release),
    ask(opened, 'POST', '/api/groups', { name: 'Too late' }),
  ])
  expect(before).toMatchObject({ status: 'fulfilled', value: { status: 201 } })
  expect(after).toMatchObject({ status: 'rejected', reason: { name: 'ClosedError' } })
  await opened.app.close(release) // told twice: let go of once
  expect(release).toHaveBeenCalledTimes(1)
})
