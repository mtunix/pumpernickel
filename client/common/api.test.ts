import { api } from './api.ts'
import { writes } from '../offline/writes.ts'
import { startTestApi } from '../testing/test-api.ts'

test('a queueable url through api.put is refused: a queueable change is sent as itself, with api.send', async () => {
  const server = startTestApi()
  expect(() => api.put('/api/weights/2026-11-10', { kg: 80 })).toThrow('PUT /api/weights/2026-11-10 is a queueable change: send it with api.send')
  expect(() => api.delete('/api/diary/1')).toThrow('DELETE /api/diary/1 is a queueable change: send it with api.send')
  expect((await server.get('/api/weights?from=2026-11-01&to=2026-11-30')).body.weighIns).toEqual([]) // nothing sent

  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  expect((await server.get('/api/weights?from=2026-11-01&to=2026-11-30')).body.weighIns).toEqual([{ date: '2026-11-10', kg: 80 }])
})
