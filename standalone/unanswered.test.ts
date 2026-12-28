// @vitest-environment jsdom
// The changes a closed page left on their way (unanswered.ts).
import type { ApiAnswer, ApiRequest } from './router.ts'
import { keepingUnanswered } from './unanswered.ts'

beforeEach(() => localStorage.clear())
const change = (name: string): ApiRequest => ({ method: 'PUT', url: `/api/${name}`, headers: { 'idempotency-key': name }, body: '{}' })
const done: ApiAnswer = { status: 200, headers: {}, body: '{}' }
const never = () => new Promise<never>(() => {})

test('what was on its way when the page closed is sent first at the next start, in its order, as it was', async () => {
  const closed = keepingUnanswered(never) // a page that goes before any answer
  for (const name of ['a', 'b', 'c']) void closed(change(name))
  void closed({ method: 'GET', url: '/api/groups', headers: {} })

  const sent: ApiRequest[] = []
  const ask = keepingUnanswered(async (request) => (sent.push(request), done))
  await ask(change('d'))
  expect(sent).toEqual([change('a'), change('b'), change('c'), change('d')])
  expect(localStorage).toHaveLength(0)

  keepingUnanswered(async (request) => (sent.push(request), done))
  expect(sent).toHaveLength(4) // once
})

test('what was left stays for the next start when this one gets no answer (the database held by another tab)', async () => {
  void keepingUnanswered(never)(change('a'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  keepingUnanswered(() => Promise.reject(new Error('held elsewhere')))
  await new Promise((settled) => setTimeout(settled))

  const sent: ApiRequest[] = []
  keepingUnanswered(async (request) => (sent.push(request), done))
  expect(sent).toEqual([change('a')])
})

test('a change that was answered, or failed with the page told, is not sent again', async () => {
  await keepingUnanswered(async () => ({ ...done, status: 400 }))(change('refused'))
  await expect(keepingUnanswered(() => Promise.reject(new Error('gone')))(change('failed'))).rejects.toThrow('gone')
  expect(localStorage).toHaveLength(0)
})
