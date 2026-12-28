// @vitest-environment jsdom
// The changes a closed page left on their way (unanswered.ts).
import type { ApiAnswer, ApiRequest } from './router.ts'
import { keepingUnanswered } from './unanswered.ts'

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
  await keepingUnanswered(never, { locks: undefined }).sendLeft()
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
