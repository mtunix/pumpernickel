// More with sign-in (AUTH=accounts): who is signed in, More → Account (a new password, the signed-in devices), and
// signing out, which deletes the person's data on the device (account.ts, offline/person-data.ts).
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { signedInCookie } from '../server/test-databases.ts'
import { getAccount, resetAccount, signIn, startAccount } from './account.ts'
import { api } from './api.ts'
import { setLanguage } from './i18n/index.ts'
import { databaseName } from './offline/idb.ts'
import { pendingWrites, resetQueue } from './offline/queue.ts'
import { personalKey } from './person.ts'
import { Root } from './Root.tsx'
import { startAccountsTestApi, startTestApi } from './test-api.ts'
import { settleRequests } from './test-requests.ts'
import { setUnits } from './units.ts'

const firefox = 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0'

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
})

/** Ann signed in on this page (at /more), with the setup done; also on a phone (Firefox on Android), whose cookie is returned. */
async function annAtMore() {
  const server = await startAccountsTestApi({ ann: 'anns password' })
  await server.api.put('/api/setup').set('Cookie', await signedInCookie(server.orm, server.ids.ann)).send({ done: true })
  const signedIn = await server.api.post('/api/auth/login').set('User-Agent', firefox).send({ username: 'ann', password: 'anns password' })
  const phone = String(signedIn.headers['set-cookie']).split(';')[0]
  window.history.replaceState(null, '', '/more')
  render(<Root />)
  await startAccount()
  await signIn('ann', 'anns password')
  return { ...server, phone }
}

const databases = async () => (await indexedDB.databases()).map((db) => db.name)

test('More shows who is signed in, opening their account; a new password needs the current one and signs the other devices out', async () => {
  const { api: server, phone } = await annAtMore()
  const account = await screen.findByRole('button', { name: /^Signed in as/ })
  expect(account).toHaveTextContent('Signed in asAnn (ann · Admin)Password, signed-in devices')
  await userEvent.click(account)
  expect(window.location.pathname).toBe('/more/account')
  expect(screen.getByRole('heading', { level: 1, name: 'Account' })).toBeInTheDocument()

  const form = within(screen.getByRole('form', { name: 'Password' }))
  await userEvent.type(form.getByLabelText('Current password'), 'not my password')
  await userEvent.type(form.getByLabelText('New password'), 'anns new password')
  await userEvent.type(form.getByLabelText('New password again'), 'anns new password')
  await userEvent.click(form.getByRole('button', { name: 'Change password' }))
  expect(await form.findByText('The current password is wrong.')).toBeInTheDocument()

  await userEvent.clear(form.getByLabelText('Current password'))
  await userEvent.type(form.getByLabelText('Current password'), 'anns password')
  await userEvent.click(form.getByRole('button', { name: 'Change password' }))
  expect(await form.findByRole('status')).toHaveTextContent('Password changed. Signed out on 2 other devices.') // the phone, the test's session
  expect(form.getByLabelText('New password')).toHaveValue('')
  await server.get('/api/me').set('Cookie', phone).expect(401)
  expect(getAccount()).toMatchObject({ status: 'signedIn' }) // this device stays signed in
  await server.post('/api/auth/login').send({ username: 'ann', password: 'anns new password' }).expect(200)
})

test('the signed-in devices: this one marked, another signed out from here', async () => {
  const { api: server, phone } = await annAtMore()
  window.history.replaceState(null, '', '/more/account')
  window.dispatchEvent(new Event('popstate'))
  const devices = within(await screen.findByRole('list', { name: 'Signed-in devices' }))
  const rows = await devices.findAllByRole('listitem')
  expect(rows).toHaveLength(3) // this browser, the phone, and the test's own session (annAtMore)
  const thisOne = rows.find((row) => within(row).queryByText('This device'))!
  expect(within(thisOne).queryByRole('button')).not.toBeInTheDocument()
  expect(thisOne).toHaveTextContent(/Last used .*, \d\d:\d\d · signed in /)
  await userEvent.click(devices.getByRole('button', { name: 'Sign out Firefox on Android' }))
  await vi.waitFor(() => expect(devices.getAllByRole('listitem')).toHaveLength(2))
  await server.get('/api/me').set('Cookie', phone).expect(401)
})

test("signing out: the server's session ends, and the person's data on the device goes with it; the sign-in page", async () => {
  const { ids } = await annAtMore()
  setUnits('imperial')
  await api.put('/api/weights/2026-11-10', { kg: 80 }) // sent: nothing waiting
  expect(await databases()).toContain(databaseName(ids.ann))

  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
  const dialog = within(await screen.findByRole('alertdialog', { name: 'Sign out on this device?' }))
  expect(dialog.getByText('Your data on this device is deleted from it; it stays on the server. Next time, sign in with your username and password.')).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Sign out' }))

  expect(await screen.findByRole('region', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('note')).not.toBeInTheDocument() // not "you have been signed out": they did it
  expect(getAccount()).toEqual({ status: 'signedOut' })
  expect(await databases()).not.toContain(databaseName(ids.ann))
  expect(Object.keys(localStorage).filter((key) => key.includes(ids.ann))).toEqual([])
  expect(localStorage.getItem(personalKey(ids.ann, 'units'))).toBeNull()
  expect((await fetch('/api/me')).status).toBe(401) // this browser's session is over
})

test('signing out with changes not sent: the warning counts them; staying keeps them, "Sign out anyway" deletes them', async () => {
  const { orm, ids, api: server } = await annAtMore()
  const online = globalThis.fetch
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/weights')) throw new TypeError('Failed to fetch') // these can't get through
    return online(url, init)
  }) as typeof fetch)
  await api.put('/api/weights/2026-11-10', { kg: 80 })
  await api.put('/api/weights/2026-11-11', { kg: 81 })

  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
  let dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByText(/^2 changes were not sent yet\. Signing out now deletes them from this device: they are lost\./)).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Stay signed in' }))
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(pendingWrites()).toHaveLength(2)

  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  dialog = within(await screen.findByRole('alertdialog'))
  await userEvent.click(dialog.getByRole('button', { name: 'Sign out anyway' }))
  expect(await screen.findByRole('region', { name: 'Sign in' })).toBeInTheDocument()
  expect(await databases()).not.toContain(databaseName(ids.ann))
  const weight = await server.get('/api/weight/2026-11-10').set('Cookie', await signedInCookie(orm, ids.ann))
  expect(weight.body).toBeNull() // lost, as the warning said
})

test('signing out without a connection says it needs one, and deletes nothing', async () => {
  const { ids } = await annAtMore()
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
  expect(await screen.findByText("You're offline. Signing out needs a connection.")).toBeInTheDocument()
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.ann } })
  expect(await databases()).toContain(databaseName(ids.ann))
})

test('AUTH=none: no account, no signing out', async () => {
  const server = startTestApi()
  await server.put('/api/setup').send({ done: true })
  window.history.replaceState(null, '', '/more/account')
  render(<Root />)
  await startAccount()
  expect(await screen.findByRole('button', { name: /^Settings/ })).toBeInTheDocument() // the address shows More
  expect(screen.queryByRole('button', { name: /^Signed in as/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
})

test('More and the account in German', async () => {
  await annAtMore()
  await screen.findByRole('button', { name: /^Signed in as/ })
  await settleRequests() // (the start's GET /api/settings, which would set the language back)
  setLanguage('de-DE')
  const account = await screen.findByRole('button', { name: /^Angemeldet als/ })
  expect(account).toHaveTextContent('Angemeldet alsAnn (ann · Admin)Passwort, angemeldete Geräte')
  await userEvent.click(screen.getByRole('button', { name: 'Abmelden' }))
  const dialog = within(await screen.findByRole('alertdialog', { name: 'Auf diesem Gerät abmelden?' }))
  await userEvent.click(dialog.getByRole('button', { name: 'Angemeldet bleiben' }))
  await userEvent.click(account)
  expect(screen.getByRole('heading', { level: 1, name: 'Konto' })).toBeInTheDocument()
  const form = within(screen.getByRole('form', { name: 'Passwort' }))
  expect(form.getByLabelText('Aktuelles Passwort')).toBeInTheDocument()
  expect(form.getByRole('button', { name: 'Passwort ändern' })).toBeInTheDocument()
  expect(await screen.findByText('Dieses Gerät')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Firefox auf Android abmelden' })).toBeInTheDocument()
})
