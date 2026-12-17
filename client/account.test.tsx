// Who the app is for (account.ts, Root.tsx): GET /api/me at start, the person's data on the device as theirs.
import { render, screen } from '@testing-library/react'
import { resetAccount, startAccount } from './account.ts'
import { activePerson, personalKey } from './person.ts'
import { Root } from './Root.tsx'
import { startTestApi } from './test-api.ts'

beforeEach(() => resetAccount())

test('AUTH=none: the app opens for the first person, without signing in; what the device keeps is theirs', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  const sent: (string | null)[] = []
  const server = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    sent.push(new Headers(init.headers).get('X-Pumpernickel-Person'))
    return server(url, init)
  })
  window.history.replaceState(null, '', '/more/settings')
  render(<Root />)
  await startAccount()
  expect(await screen.findByRole('radiogroup', { name: 'Units' })).toBeInTheDocument()
  const me = (await api.get('/api/me')).body
  expect(activePerson()).toEqual(me)
  expect(sent.length).toBeGreaterThan(2) // /api/me, /api/settings, /api/setup
  expect(sent[0]).toBeNull() // GET /api/me: as nobody in particular
  expect(sent.slice(1)).toEqual(sent.slice(1).map(() => me.id)) // everything else as theirs
  expect(localStorage.getItem(personalKey(me.id, 'units'))).toBe('metric')
})
