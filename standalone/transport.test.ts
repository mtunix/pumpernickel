// The page's requests on their way to the worker (transport.ts).
import type { ApiAnswer, ApiRequest } from './router.ts'
import { answeredBy } from './transport.ts'

const answers = (answer: ApiAnswer) => {
  const asked: ApiRequest[] = []
  return { asked, transport: answeredBy(async (request) => (asked.push(request), answer)) }
}

test('an answer is a Response like the server sends', async () => {
  const { transport, asked } = answers({ status: 400, headers: { 'content-type': 'application/json; charset=utf-8' }, body: '{"error":"no"}' })
  const response = await transport('/api/groups?x=1', { headers: { 'Accept-Language': 'de-DE' } })
  expect(asked).toEqual([{ method: 'GET', url: '/api/groups?x=1', headers: { 'accept-language': 'de-DE' }, body: undefined }])
  expect([response.status, response.headers.get('Content-Type'), await response.json()]).toEqual([400, 'application/json; charset=utf-8', { error: 'no' }])
})

test('an answer without a body', async () => {
  const { transport } = answers({ status: 204, headers: {}, body: null })
  expect((await transport('/api/groups/1', { method: 'DELETE' })).status).toBe(204)
})

test('every change has a key of its own, so it can be sent again; one it has already is kept', async () => {
  const { transport, asked } = answers({ status: 200, headers: {}, body: '{}' })
  await transport('/api/groups', { method: 'POST', body: '{}' })
  await transport('/api/groups', { method: 'POST', body: '{}' })
  await transport('/api/groups', { method: 'POST', body: '{}', headers: { 'Idempotency-Key': 'queued-1' } })
  await transport('/api/groups', {})
  const keys = asked.map(({ headers }) => headers['idempotency-key'])
  expect(keys).toEqual([expect.stringMatching(/^[\w-]{36}$/), expect.stringMatching(/^[\w-]{36}$/), 'queued-1', undefined])
  expect(keys[0]).not.toBe(keys[1])
})

test('a file is refused: only a server takes one', async () => {
  const { transport } = answers({ status: 200, headers: {}, body: '{}' })
  await expect(transport('/api/import/ont', { method: 'POST', body: new Blob(['zip']) })).rejects.toThrow('sends no text')
})
