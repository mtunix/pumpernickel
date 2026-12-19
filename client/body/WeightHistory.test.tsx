import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { WeightHistory } from './WeightHistory.tsx'
import { startTestApi } from '../testing/test-api.ts'

test('a weigh-in the server refuses to delete says why', async () => {
  const api = startTestApi()
  await api.put('/api/weights/2026-11-09').send({ kg: 80 })
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    init?.method === 'DELETE' ? Response.json({ error: 'Not deleted.' }, { status: 400 }) : toApi(url, init),
  )
  render(<WeightHistory today="2026-11-10" />)

  await userEvent.click(await screen.findByRole('button', { name: 'Delete weigh-in of Mon 9 Nov' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Not deleted.')
})
