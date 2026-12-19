// Who the app is for (account.ts, app/Root.tsx, accounts/signin/SignInPage.tsx): GET /api/me at start, the sign-in page
import { writes } from '../offline/writes.ts'
// while nobody is signed in, a 401 mid-session, and each person's data on the device kept apart
// (offline/person-data.ts).
import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { signedInCookie } from '../../server/testing/test-databases.ts'
import { checkMe, getAccount, resetAccount, signIn, startAccount } from './account.ts'
import { api } from '../common/api.ts'
import { setLanguage } from '../i18n/index.ts'
import { waitingIn } from '../offline/idb.ts'
import { flush, pendingWrites, queueLoaded, resetQueue } from '../offline/queue.ts'
import { fakeCaches } from '../testing/test-caches.ts'
import { activePerson, personalKey } from '../common/person.ts'
import { Root } from '../app/Root.tsx'
import { startAccountsTestApi, startTestApi } from '../testing/test-api.ts'
import { getUnits, setUnits } from '../common/units.ts'

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
})

/** The test API with Ann (the admin, who has the data) and Bea; the switch between it and no network. */
async function twoPeople() {
  const server = await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' })
  const online = globalThis.fetch
  /** What the server has as someone's weigh-in on a day (asked with a session of their own). */
  const weighIn = async (username: string, date = '2026-11-10') =>
    (await server.api.get(`/api/weight/${date}`).set('Cookie', await signedInCookie(server.orm, server.ids[username]))).body?.weighIn ?? null
  return { ...server, weighIn, goOffline: () => vi.stubGlobal('fetch', noNetwork), goOnline: () => vi.stubGlobal('fetch', online) }
}

/** Signs in on the sign-in page. */
async function signInOnPage(username: string, password: string) {
  const form = within(await screen.findByRole('form', { name: 'Sign in' }))
  const name = form.getByRole('textbox', { name: 'Username' })
  await userEvent.clear(name)
  await userEvent.type(name, username)
  await userEvent.type(form.getByLabelText('Password'), password)
  await userEvent.click(form.getByRole('button', { name: 'Sign in' }))
}

const signInPage = () => screen.findByRole('region', { name: 'Sign in' })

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
  expect(screen.queryByRole('region', { name: 'Sign in' })).not.toBeInTheDocument()
})

test("signing in: the page at any address, the server's refusal, then the app at that address as that person", async () => {
  const { api, orm, ids } = await twoPeople()
  await api
    .put('/api/setup')
    .set('Cookie', await signedInCookie(orm, ids.ann))
    .send({ done: true }) // (else /welcome opens)
  window.history.replaceState(null, '', '/more/settings')
  render(<Root />)
  await startAccount()
  expect(await signInPage()).toBeInTheDocument()
  expect(screen.getByText('Forgot your password? Ask your admin for a reset link.')).toBeInTheDocument()
  expect(screen.queryByRole('note')).not.toBeInTheDocument() // the server is set up; no session ended here

  await signInOnPage('ann', 'wrong password!')
  expect(await screen.findByText('Wrong username or password.')).toBeInTheDocument()
  expect(screen.getByLabelText('Password')).toHaveValue('')

  await signInOnPage('  Ann ', 'anns password')
  expect(await screen.findByRole('radiogroup', { name: 'Units' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/more/settings')
  expect(activePerson()).toMatchObject({ id: ids.ann, username: 'ann', displayName: 'Ann', role: 'admin', auth: 'accounts' })
})

test('a session ending mid-way keeps the waiting changes on the device, not the saved answers; the changes are sent once the same person signs in again', async () => {
  const { ids, weighIn, goOffline, goOnline, endSessions } = await twoPeople()
  const caches = fakeCaches()
  vi.stubGlobal('caches', caches)
  render(<Root />)
  await startAccount()
  await act(() => signIn('ann', 'anns password'))
  expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.ann } })
  await (await caches.open(`api-${ids.ann}`)).put(new Request('https://app.test/api/settings'), new Response('{}'))

  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  expect(pendingWrites()).toHaveLength(1)
  await endSessions() // e.g. expired, or signed out on another device
  goOnline()
  await act(() => flush())

  expect(await signInPage()).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent(
    'Ann, you have been signed out on this device. Sign in again to go on: your changes waiting here are sent then.',
  )
  expect(screen.getByRole('textbox', { name: 'Username' })).toHaveValue('ann')
  expect(await weighIn('ann')).toBeNull()
  expect(activePerson()).toBeNull() // a reload shows the sign-in page too
  expect([...caches.stores.keys()]).toEqual([]) // her saved answers are gone from the device (offline/person-data.ts)
  expect(await waitingIn(ids.ann)).toBe(1) // her change waits

  await signInOnPage('ann', 'anns password')
  await vi.waitFor(async () => expect(await weighIn('ann')).toBe(80))
  expect(pendingWrites()).toEqual([])
})

test("someone else signing in on the device never sends or sees the first person's waiting changes or settings", async () => {
  const { weighIn, goOffline, goOnline, endSessions } = await twoPeople()
  render(<Root />)
  await startAccount()
  await act(() => signIn('ann', 'anns password'))
  setUnits('imperial')
  await api.put('/api/settings', { units: 'imperial' })
  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  await endSessions()
  goOnline()
  await act(() => flush())
  await signInPage()

  await signInOnPage('bea', 'beas password')
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea' } }))
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  expect(getUnits()).toBe('metric')
  await act(() => flush())
  expect(await weighIn('bea')).toBeNull()
  expect(await weighIn('ann')).toBeNull()

  // Bea's session ends too; Ann signs in again: hers are sent, as hers.
  await endSessions()
  await act(() => checkMe())
  await signInOnPage('ann', 'anns password')
  await vi.waitFor(async () => expect(await weighIn('ann')).toBe(80))
  expect(getUnits()).toBe('imperial')
  expect(await weighIn('bea')).toBeNull()
})

test("someone else signed in on the device in another tab: the page follows them; the first person's queue waits, unsent", async () => {
  const { ids, weighIn, goOffline, goOnline } = await twoPeople()
  render(<Root />)
  await startAccount()
  await act(() => signIn('ann', 'anns password'))
  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  goOnline()
  // Another tab signs Bea in on this device (the same cookie): Ann's requests are now refused as hers (401).
  await fetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'bea', password: 'beas password' }) })
  await act(() => flush())
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.bea } }))
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  expect(await weighIn('bea')).toBeNull()
  expect(await weighIn('ann')).toBeNull()
})

test('without a connection the sign-in page says so, and a sign-in tried says so too', async () => {
  await startAccountsTestApi({ ann: 'anns password' })
  vi.stubGlobal('fetch', noNetwork)
  render(<Root />)
  await startAccount() // nobody signed in at the last start, and no answer
  expect(await signInPage()).toBeInTheDocument()
  expect(await screen.findByText('No connection to the server. Signing in needs one.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  await signInOnPage('ann', 'anns password')
  expect(await screen.findAllByText('No connection to the server. Signing in needs one.')).toHaveLength(2)
})

test('a server not set up yet says where the setup link is; too many failed sign-ins: the server says when to try again', async () => {
  const fresh = await startAccountsTestApi({}, { rateLimit: {} }) // the admin has no password yet; the real limits
  render(<Root />)
  await startAccount()
  expect(await screen.findByRole('note')).toHaveTextContent("This server isn't set up yet. Open the setup link from the server's log")
  for (let i = 0; i < 10; i++) await fresh.api.post('/api/auth/login').send({ username: 'admin', password: 'not the password' })
  await signInOnPage('admin', 'not the password')
  expect(await screen.findByText('Too many failed sign-ins. Try again in 15 minutes.')).toBeInTheDocument()
})

test('the sign-in page in the language last chosen on the device (nobody is known yet)', async () => {
  await startAccountsTestApi({ ann: 'anns password' })
  setLanguage('de-DE') // (with nobody signed in: the device's)
  render(<Root />)
  await startAccount()
  const page = within(await screen.findByRole('region', { name: 'Anmelden' }))
  expect(page.getByRole('textbox', { name: 'Benutzername' })).toBeInTheDocument()
  expect(page.getByLabelText('Passwort')).toBeInTheDocument()
  expect(page.getByText('Passwort vergessen? Lass dir von deinem Admin einen Link zum Zurücksetzen geben.')).toBeInTheDocument()
  await userEvent.type(page.getByRole('textbox', { name: 'Benutzername' }), 'ann')
  await userEvent.type(page.getByLabelText('Passwort'), 'falsch falsch')
  await userEvent.click(page.getByRole('button', { name: 'Anmelden' }))
  expect(await screen.findByText('Benutzername oder Passwort ist falsch.')).toBeInTheDocument()
})
