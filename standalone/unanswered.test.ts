// @vitest-environment jsdom
// The changes a closed page left on their way (unanswered.ts).
import type { ApiAnswer, ApiRequest } from './router.ts'
import { keepingUnanswered, keysInNotes } from './unanswered.ts'

beforeEach(() => localStorage.clear())
const change = (name: string): ApiRequest => ({ method: 'PUT', url: `/api/${name}`, headers: { 'idempotency-key': name }, body: '{}' })
const done: ApiAnswer = { status: 200, headers: {}, body: '{}' }
const never = () => new Promise<never>(() => {})
const settled = () => new Promise((resolve) => setTimeout(resolve))

/** The browser's locks, as far as they say which tabs are there. */
function fakeLocks() {
  const held = new Set<string>()
  const locks = {
    request: async (name: string) => void held.add(name),
    query: async () => ({ held: [...held].map((name) => ({ name })), pending: [] }),
  } as unknown as LockManager
  return { locks, close: (tab: string) => void held.delete(`pumpernickel-tab:${tab}`) }
}

test('what was on its way when the page closed is sent first at the next start, in its order, as it was', async () => {
  const { locks, close } = fakeLocks()
  const closed = keepingUnanswered(never, { locks, tab: 'one' }) // a page that goes before any answer
  for (const name of ['a', 'b', 'c']) void closed.ask(change(name))
  void closed.ask({ method: 'GET', url: '/api/groups', headers: {} })
  await settled()
  close('one')

  const sent: ApiRequest[] = []
  const page = keepingUnanswered(async (request) => (sent.push(request), done), { locks, tab: 'two' })
  const read: ApiRequest = { method: 'GET', url: '/api/groups', headers: {} }
  await Promise.all([page.ask(read), page.ask(change('d'))])
  expect(sent).toEqual([change('a'), change('b'), change('c'), read, change('d')])
  await settled()
  expect(localStorage).toHaveLength(0)

  await keepingUnanswered(async (request) => (sent.push(request), done), { locks, tab: 'three' }).sendLeft()
  expect(sent).toHaveLength(5) // once
})

test('what another open tab has under way is left alone until that tab is gone', async () => {
  const { locks, close } = fakeLocks()
  void keepingUnanswered(never, { locks, tab: 'one' }).ask(change('a'))
  const sent: ApiRequest[] = []
  const other = keepingUnanswered(async (request) => (sent.push(request), done), { locks, tab: 'two' })
  await other.ask(change('b'))
  expect(sent).toEqual([change('b')])

  close('one')
  await other.sendLeft() // (the tab has taken the database over)
  await settled()
  expect(sent).toEqual([change('b'), change('a')])
  expect(localStorage).toHaveLength(0)
})

test('what is under way here is not sent a second time by taking the database over', async () => {
  const { locks } = fakeLocks()
  const sent: ApiRequest[] = []
  const page = keepingUnanswered((request) => (sent.push(request), never()), { locks: { ...locks, query: async () => ({}) }, tab: 'one' })
  void page.ask(change('a'))
  await page.sendLeft()
  await settled()
  expect(sent).toEqual([change('a')])
})

test('what was left stays for the next start when no answer comes', async () => {
  void keepingUnanswered(never, { locks: undefined }).ask(change('a'))
  void keepingUnanswered(never, { locks: undefined }).sendLeft()
  await settled()
  const sent: ApiRequest[] = []
  await keepingUnanswered(async (request) => (sent.push(request), done), { locks: undefined }).sendLeft()
  expect(sent).toEqual([change('a')])
})

test('a change that was answered, or failed with the page told, is not sent again', async () => {
  const { locks } = fakeLocks()
  await keepingUnanswered(async () => ({ ...done, status: 400 }), { locks }).ask(change('refused'))
  await expect(keepingUnanswered(() => Promise.reject(new Error('gone')), { locks }).ask(change('failed'))).rejects.toThrow('gone')
  expect(localStorage).toHaveLength(0)
})

describe('a change left by a closed page, sent by the next', () => {
  const answers = (of: Record<string, ApiAnswer | Error>) => async (request: ApiRequest) => {
    sent.push(request.headers['idempotency-key'])
    const answer = of[request.headers['idempotency-key']] ?? done
    if (answer instanceof Error) throw answer
    return answer
  }
  const refusal = (status: number, error: string, reason?: string): ApiAnswer => ({ status, headers: {}, body: JSON.stringify({ error, reason }) })
  const noRoom = refusal(500, 'No room')
  let sent: string[]
  const tell = vi.fn()
  const left = async (...names: string[]) => {
    const closed = keepingUnanswered(never, { locks: undefined, tab: 'closed' })
    for (const name of names) void closed.ask(change(name))
    await settled()
    sent = []
    tell.mockClear()
  }
  const next = (of: Record<string, ApiAnswer | Error> = {}) => keepingUnanswered(answers(of), { locks: undefined, tab: 'next', tell })
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))

  test('refused: the person is told why, once, and what came after it is made', async () => {
    await left('a', 'b')
    await next({ a: refusal(400, 'That name is taken') }).sendLeft()
    expect(tell.mock.calls).toEqual([[change('a'), 'That name is taken']])
    expect(sent).toEqual(['a', 'b'])
    expect(localStorage).toHaveLength(0)
  })

  test.each([
    ['answered as failed', noRoom],
    ['without an answer', new Error('No room')],
  ])('it fails (%s): kept for the next start, and made then', async (_name, answer) => {
    await left('a')
    await next({ a: answer }).sendLeft()
    expect(tell).not.toHaveBeenCalled()
    await next().sendLeft()
    expect(sent).toEqual(['a', 'a'])
    expect(localStorage).toHaveLength(0)
  })

  test('it failed: tried again before a new change, so it never goes over that', async () => {
    await left('a')
    const of: Record<string, ApiAnswer> = { a: noRoom }
    const page = next(of)
    await page.sendLeft()
    delete of.a // (room again)
    await page.ask(change('b'))
    expect(sent).toEqual(['a', 'a', 'b'])
    expect(tell).not.toHaveBeenCalled()
    expect(localStorage).toHaveLength(0)
  })

  test('it fails and a later one is made: it is given up, and the person told', async () => {
    await left('a')
    const page = next({ a: noRoom, b: noRoom })
    await page.ask(change('b')) // (the page itself says that this one failed)
    expect(tell).not.toHaveBeenCalled()
    expect(localStorage).toHaveLength(1)
    await page.ask(change('c'))
    expect(tell.mock.calls).toEqual([[change('a')]])
    expect(localStorage).toHaveLength(0)

    await left('d', 'e', 'f')
    await next({ e: noRoom }).sendLeft()
    expect(tell.mock.calls).toEqual([[change('e')]])
    expect(localStorage).toHaveLength(0)
  })

  test('of the data before a restore, or of something deleted already: it goes without a word', async () => {
    await left('a')
    await next({ a: refusal(401, 'Someone else') }).sendLeft()
    void keepingUnanswered(never, { locks: undefined }).ask({ ...change('b'), method: 'DELETE' })
    await settled()
    await next({ b: refusal(404, 'Not there') }).sendLeft()
    expect(tell).not.toHaveBeenCalled()
    expect(localStorage).toHaveLength(0)
  })

  test('still running in the worker: it is left to that', async () => {
    await left('a')
    const page = next({ a: refusal(409, 'Still being saved', 'running') })
    await page.sendLeft()
    expect(tell).not.toHaveBeenCalled()
    expect(localStorage).toHaveLength(1)
  })

  test('its key is among those not to be forgotten, for as long as it may be sent', async () => {
    await left('a', 'b')
    expect(keysInNotes()).toEqual(['a', 'b'])
    await next({ b: noRoom }).sendLeft()
    expect(keysInNotes()).toEqual(['b'])
  })
})
