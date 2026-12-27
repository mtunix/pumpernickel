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

test("the goal line is the goal weight in force today, not a later version's", async () => {
  const api = startTestApi()
  const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
  await api.put('/api/profile').send({ ...person, validFrom: '2026-11-01', goalWeightKg: 78 })
  await api.put('/api/profile').send({ ...person, validFrom: '2027-01-01', goalWeightKg: 75 })
  await api.put('/api/weights/2026-11-09').send({ kg: 80 })
  render(<WeightHistory today="2026-11-10" />)

  expect(await screen.findByText(/78 kg/)).toBeInTheDocument()
  expect(screen.queryByText(/75 kg/)).not.toBeInTheDocument()
})
