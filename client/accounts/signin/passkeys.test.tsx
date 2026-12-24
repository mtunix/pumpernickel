// Passkeys as the pages show them (SignInPage, InvitePage, SetupPage, ResetPage, LinkPage, More → Account): against the
// real API with passkeys at this page's address (jsdom's http://localhost:3000), the browser's passkey dialog replaced
// by the tests' software authenticator (server/auth/fake-authenticator.ts) through the seam (webauthn.ts).
import { cleanup, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { fakeAuthenticator, type FakeAuthenticator } from '../../../server/auth/fake-authenticator.ts'
import { authSettings } from '../../../server/auth/settings.ts'
import { Passkey, Session } from '../../../server/auth/entities.ts'
import { User } from '../../../server/platform/users.ts'
import { signedInCookie } from '../../../server/testing/test-databases.ts'
import { getAccount, resetAccount, startAccount } from '../account.ts'
import { setLanguage } from '../../i18n/index.ts'
import { resetQueue } from '../../offline/queue.ts'
import { Root } from '../../app/Root.tsx'
import { startAccountsTestApi } from '../../testing/test-api.ts'
import { passkeys } from './webauthn.ts'

const origin = window.location.origin // (http://localhost:3000: a passkey's address on this machine)
let authenticator: FakeAuthenticator

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
  authenticator = fakeAuthenticator(origin)
  vi.spyOn(passkeys, 'supported').mockReturnValue(true)
  vi.spyOn(passkeys, 'create').mockImplementation(async (options) => authenticator.create(options))
  vi.spyOn(passkeys, 'get').mockImplementation(async (options) => authenticator.get(options))
})

afterEach(() => {
  vi.useRealTimers()
})

/**
 * The API with passkeys at this page's address (env over that): ann (an admin, with a password) and bea (a member, with
 * one), both with the app's setup done (no welcome steps).
 */
async function withPasskeys(env: Record<string, string> = {}) {
  const server = await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' }, { auth: authSettings({ PUBLIC_URL: origin, ...env }) })
  for (const id of Object.values(server.ids))
    await server.api
      .put('/api/setup')
      .set('Cookie', await signedInCookie(server.orm, id))
      .send({ done: true })
      .expect(200)
  return server
}

/** The page at path, as a browser opens it (a new start of the app). */
async function open(path: string) {
  cleanup()
  resetAccount()
  window.history.replaceState(null, '', path)
  render(<Root />)
  await startAccount()
}

/** More → Account's passkeys card (there now). */
const card = () => within(screen.getByRole('region', { name: 'Passkeys' }))

/** A browser's error as the passkey dialog throws it (the person closed it: NotAllowedError). */
const browserError = (name: string) => Object.assign(new Error(`${name} from the browser`), { name })

/** username's passkey (in the authenticator) added through the API (signed in with password there, not on the page). */
async function givePasskey(server: Awaited<ReturnType<typeof startAccountsTestApi>>, username: string, password: string) {
  const signedIn = await server.api.post('/api/auth/login').send({ username, password }).expect(200)
  const device = String(signedIn.headers['set-cookie']).split(';')[0]
  const page = { 'X-Pumpernickel-Person': signedIn.body.id as string } // (as their page: the app sends it)
  const start = await server.api.post('/api/auth/passkeys/start').set('Cookie', device).set(page).send({ intent: 'add' }).expect(200)
  const flow = ([] as string[])
    .concat(start.headers['set-cookie'])
    .find((value) => value.startsWith('pn_passkey='))!
    .split(';')[0]
  await server.api
    .post('/api/auth/passkeys/finish')
    .set('Cookie', `${device}; ${flow}`)
    .set(page)
    .send({ response: authenticator.create(start.body.options), name: 'Phone' })
    .expect(201)
}

test('the sign-in page: "Sign in with a passkey" next to the password form; cancelled is calm; a passkey not known here says so', async () => {
  const server = await withPasskeys()
  await givePasskey(server, 'bea', 'beas password')
  await open('/history')
  const page = within(await screen.findByRole('region', { name: 'Sign in' }))
  const button = await page.findByRole('button', { name: 'Sign in with a passkey' })
  expect(page.getByText('or')).toBeInTheDocument()
  // Cancelled in the browser's dialog: a calm line, no error.
  vi.mocked(passkeys.get).mockRejectedValueOnce(browserError('NotAllowedError'))
  await userEvent.click(button)
  expect(await page.findByRole('status')).toHaveTextContent('Cancelled.')
  expect(page.queryByRole('alert')).not.toBeInTheDocument()
  // A passkey this server doesn't know (another authenticator's).
  const other = fakeAuthenticator(origin)
  other.create({ challenge: 'x', rp: { id: 'localhost', name: 'x' }, user: { id: 'eA', name: 'x', displayName: 'x' }, pubKeyCredParams: [] })
  vi.mocked(passkeys.get).mockImplementationOnce(async (options) => other.get(options))
  await userEvent.click(button)
  expect(await page.findByRole('alert')).toHaveTextContent("This passkey isn't known here. Sign in another way, then add it in More → Account.")
  expect(getAccount().status).toBe('signedOut')
  // Bea's: signed in, at the page she opened.
  await userEvent.click(button)
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea' } }))
  expect(window.location.pathname).toBe('/history')
  expect(await server.orm.em.fork().count(Session, { personId: server.ids.bea, method: 'passkey' })).toBe(1)
})

test('no passkey button at another address than PUBLIC_URL (a note says where), nor in a browser without passkeys; alone with PASSWORD_LOGIN=false', async () => {
  await startAccountsTestApi({ ann: 'anns password' }, { auth: authSettings({ PUBLIC_URL: 'http://pn.localhost:3000' }) })
  await open('/')
  const page = within(await screen.findByRole('region', { name: 'Sign in' }))
  expect(await page.findByText('Passkeys work at http://pn.localhost:3000.')).toBeInTheDocument()
  expect(page.queryByRole('button', { name: 'Sign in with a passkey' })).not.toBeInTheDocument()

  await withPasskeys()
  vi.mocked(passkeys.supported).mockReturnValue(false)
  await open('/')
  const without = within(await screen.findByRole('region', { name: 'Sign in' }))
  await without.findByRole('button', { name: 'Sign in' })
  expect(without.queryByRole('button', { name: 'Sign in with a passkey' })).not.toBeInTheDocument()
  expect(without.queryByText(/Passkeys work at/)).not.toBeInTheDocument()

  vi.mocked(passkeys.supported).mockReturnValue(true)
  await withPasskeys({ PASSWORD_LOGIN: 'false' })
  await open('/')
  const only = within(await screen.findByRole('region', { name: 'Sign in' }))
  expect(await only.findByRole('button', { name: 'Sign in with a passkey' })).toBeInTheDocument()
  expect(only.queryByLabelText('Password')).not.toBeInTheDocument()
  expect(only.queryByText('or')).not.toBeInTheDocument()
  expect(only.queryByText('Signing in with a password is switched off on this server.')).not.toBeInTheDocument()
})

test('an invite: "Sign up with a passkey" with the username and name only; the new account signed in', async () => {
  const server = await withPasskeys()
  const token = await server.invite('member')
  await open(`/invite?token=${token}`)
  const page = within(await screen.findByRole('region', { name: 'Join Pumpernickel' }))
  const button = await page.findByRole('button', { name: 'Sign up with a passkey' })
  await userEvent.click(button)
  expect(await page.findByRole('alert')).toHaveTextContent('Enter a username and a name to show first.')
  await userEvent.type(page.getByLabelText('Username'), 'Cid')
  await userEvent.type(page.getByLabelText('Name to show'), 'Cid C.')
  await userEvent.click(button)
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'cid', displayName: 'Cid C.', hasPassword: false } }))
  const row = await server.orm.em.fork().findOneOrFail(Passkey, { credentialId: authenticator.credentials[0].id })
  expect(row.name).toBe('Passkey') // (jsdom's browser can't be told)
})

test('the setup link with PASSWORD_LOGIN=false: only "Set up with a passkey"; the admin set up and signed in', async () => {
  const server = await withPasskeys({ PASSWORD_LOGIN: 'false' })
  await open(`/setup/admin?token=${await server.setupLink()}`)
  const page = within(await screen.findByRole('region', { name: 'Set up the admin' }))
  const button = await page.findByRole('button', { name: 'Set up with a passkey' })
  expect(page.queryByLabelText('New password')).not.toBeInTheDocument()
  await userEvent.clear(page.getByLabelText('Username'))
  await userEvent.type(page.getByLabelText('Username'), 'root')
  await userEvent.click(button)
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'root', role: 'admin', methods: ['passkey'] } }))
})

test('a reset link: "Use a passkey instead"; signed in with the new passkey', async () => {
  const server = await withPasskeys()
  await open(`/reset?token=${await server.resetLink('bea')}`)
  const page = within(await screen.findByRole('region', { name: 'Set a new password' }))
  expect(await page.findByLabelText('New password')).toBeInTheDocument() // once the link is checked
  await userEvent.click(await page.findByRole('button', { name: 'Use a passkey instead' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea' } }))
  expect(await server.orm.em.fork().count(Passkey, { personId: server.ids.bea })).toBe(1)
})

test('a sign-in link: "Add a passkey" (no "Set a password" without password sign-in); then More → Account lists it, renamed; the last way in can\'t be removed', async () => {
  const server = await withPasskeys({ PASSWORD_LOGIN: 'false' })
  await open(`/login/link?token=${await server.signInLink('bea')}`)
  const page = within(await screen.findByRole('region', { name: 'Sign in with a link' }))
  await userEvent.click(await page.findByRole('button', { name: 'Add a passkey' }))
  expect(page.queryByRole('form', { name: 'Set a password' })).not.toBeInTheDocument() // (no password sign-in here)
  expect(await page.findByText('Passkey added: you can sign in with it now.')).toBeInTheDocument()
  await userEvent.click(page.getByRole('button', { name: 'Open the app' }))

  window.history.replaceState(null, '', '/more/account')
  window.dispatchEvent(new Event('popstate'))
  await userEvent.click(await screen.findByRole('button', { name: 'Rename Passkey' }))
  expect(card().getByRole('listitem')).toHaveTextContent(/^Name of the passkey/)
  const name = card().getByLabelText('Name of the passkey')
  await userEvent.clear(name)
  await userEvent.type(name, 'Work laptop{Enter}')
  expect(await screen.findByText('Work laptop')).toBeInTheDocument()
  expect(card().getByRole('listitem')).toHaveTextContent(/^Work laptopAdded .*Your last way to sign in/)
  expect(card().getByRole('button', { name: 'Remove Work laptop' })).toBeDisabled()
  // The delete card asks no password of someone without one.
  expect(within(screen.getByRole('region', { name: 'Delete my account' })).queryByLabelText(/password/i)).not.toBeInTheDocument()
})

test('More → Account: adding with the password after 15 minutes (a wrong one refused), "already on this device", removing one', async () => {
  const server = await withPasskeys()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  await open('/more/account')
  await userEvent.type(await screen.findByLabelText('Username'), 'ann')
  await userEvent.type(screen.getByLabelText('Password'), 'anns password')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('No passkey yet.')).toBeInTheDocument()
  // Within 15 minutes: no password needed, so none asked.
  expect(card().queryByLabelText('Your password')).not.toBeInTheDocument()
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  expect(await screen.findByText('Passkey added: you can sign in with it now.')).toBeInTheDocument()
  await vi.waitFor(() => expect(card().getAllByRole('listitem')).toHaveLength(1))
  // The authenticator has one for her already: said so.
  vi.mocked(passkeys.create).mockRejectedValueOnce(browserError('InvalidStateError'))
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  expect(await within(await screen.findByRole('region', { name: 'Passkeys' })).findByRole('alert')).toHaveTextContent(
    'This device already has a passkey for you.',
  )
  // 16 minutes later: the password, asked then (a wrong one refused).
  vi.setSystemTime(Date.now() + 16 * 60_000)
  const second = fakeAuthenticator(origin) // (a security key: another authenticator)
  vi.mocked(passkeys.create).mockImplementation(async (options) => second.create(options))
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  expect(await card().findByLabelText('Your password')).toBeInTheDocument()
  expect(card().queryByRole('alert')).not.toBeInTheDocument() // (asked, not an error)
  await userEvent.type(card().getByLabelText('Your password'), 'not her password')
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  await vi.waitFor(() => expect(card().getByRole('alert')).toHaveTextContent('The current password is wrong.'))
  await userEvent.clear(card().getByLabelText('Your password'))
  await userEvent.type(card().getByLabelText('Your password'), 'anns password')
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  await vi.waitFor(() => expect(card().getAllByRole('listitem')).toHaveLength(2))
  expect(card().queryByLabelText('Your password')).not.toBeInTheDocument()
  // Removing one: asked first.
  await userEvent.click(card().getAllByRole('button', { name: 'Remove Passkey' })[0])
  const dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByText(/You can no longer sign in with “Passkey”/)).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Remove' }))
  await vi.waitFor(() => expect(card().getAllByRole('listitem')).toHaveLength(1))
  expect(await server.orm.em.fork().count(Passkey, { personId: server.ids.ann })).toBe(1)
})

test('More → Account: what an action came to goes when the next one starts: no old error beside a passkey added, nor the other way round', async () => {
  const server = await withPasskeys()
  await givePasskey(server, 'bea', 'beas password')
  await open('/more/account')
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }))
  const remove = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Phone' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
  }
  const toApi = globalThis.fetch
  const offline = () => vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  await screen.findByRole('button', { name: 'Remove Phone' })
  offline()
  await remove()
  await vi.waitFor(() => expect(card().getByRole('alert')).toHaveTextContent("You're offline. This needs a connection."))

  vi.stubGlobal('fetch', toApi)
  const second = fakeAuthenticator(origin) // (a security key: another authenticator)
  vi.mocked(passkeys.create).mockImplementation(async (options) => second.create(options))
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  expect(await screen.findByText('Passkey added: you can sign in with it now.')).toBeInTheDocument()
  expect(card().queryByRole('alert')).not.toBeInTheDocument()

  await vi.waitFor(() => expect(card().getAllByRole('listitem')).toHaveLength(2))
  offline()
  await remove()
  await vi.waitFor(() => expect(card().getByRole('alert')).toHaveTextContent("You're offline. This needs a connection."))
  expect(screen.queryByText('Passkey added: you can sign in with it now.')).not.toBeInTheDocument()
})

test('without a password, after 15 minutes: "sign in again" with the passkey, then adding works', async () => {
  const server = await withPasskeys({ PASSWORD_LOGIN: 'false' })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  await open(`/login/link?token=${await server.signInLink('bea')}`)
  await userEvent.click(await screen.findByRole('button', { name: 'Add a passkey' }))
  await screen.findByText('Passkey added: you can sign in with it now.')
  vi.setSystemTime(Date.now() + 16 * 60_000)
  window.history.replaceState(null, '', '/more/account')
  window.dispatchEvent(new Event('popstate'))
  await screen.findByRole('button', { name: 'Rename Passkey' })
  expect(card().queryByLabelText('Your password')).not.toBeInTheDocument() // (she has none)
  const second = fakeAuthenticator(origin) // (a security key: another authenticator)
  vi.mocked(passkeys.create).mockImplementation(async (options) => second.create(options))
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  const again = within(
    await screen.findByRole('group', {
      name: 'You signed in more than 15 minutes ago, or the app was switched to you since: sign in again first, then add it.',
    }),
  )
  await userEvent.click(again.getByRole('button', { name: 'Sign in again with a passkey' }))
  await vi.waitFor(() => expect(screen.queryByRole('group', { name: /sign in again first/ })).not.toBeInTheDocument()) // (signed in again: gone)
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  await vi.waitFor(() => expect(card().getAllByRole('listitem')).toHaveLength(2))
  expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea' } })
})

test('a first password (a passkey only before), more than 15 minutes after signing in: "sign in again" first, then it is set', async () => {
  const server = await withPasskeys()
  await givePasskey(server, 'bea', 'beas password')
  await server.orm.em.fork().nativeUpdate(User, { id: server.ids.bea }, { passwordHash: null })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  await open('/')
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea', hasPassword: false } }))
  vi.setSystemTime(Date.now() + 16 * 60_000)
  window.history.replaceState(null, '', '/more/account')
  window.dispatchEvent(new Event('popstate'))
  const form = within(await screen.findByRole('form', { name: 'Password' }))
  const fill = async () => {
    await userEvent.type(form.getByLabelText('New password'), 'beas first password')
    await userEvent.type(form.getByLabelText('New password again'), 'beas first password')
    await userEvent.click(form.getByRole('button', { name: 'Change password' }))
  }
  await fill()
  const again = within(
    await form.findByRole('group', { name: 'You signed in more than 15 minutes ago, or the app was switched to you since: sign in again first, then set it.' }),
  )
  expect((await server.orm.em.fork().findOneOrFail(User, { id: server.ids.bea })).passwordHash).toBeNull()
  await userEvent.click(again.getByRole('button', { name: 'Sign in again with a passkey' }))
  await vi.waitFor(() => expect(form.queryByRole('group')).not.toBeInTheDocument())
  await userEvent.clear(form.getByLabelText('New password'))
  await userEvent.clear(form.getByLabelText('New password again'))
  await fill()
  expect(await form.findByRole('status')).toHaveTextContent('Password changed.')
  await server.api.post('/api/auth/login').send({ username: 'bea', password: 'beas first password' }).expect(200)
  // She has a password from now on: 16 minutes later it is what adding a passkey asks.
  vi.setSystemTime(Date.now() + 16 * 60_000)
  await userEvent.click(card().getByRole('button', { name: 'Add a passkey' }))
  expect(await card().findByLabelText('Your password')).toBeInTheDocument()
  expect(card().queryByRole('alert')).not.toBeInTheDocument()
})

test('in German', async () => {
  const server = await withPasskeys()
  setLanguage('de-DE') // (with nobody signed in: the device's)
  await server.api
    .put('/api/settings')
    .set('Cookie', await signedInCookie(server.orm, server.ids.bea))
    .send({ language: 'de-DE' })
    .expect(200) // (hers, once signed in)
  await givePasskey(server, 'bea', 'beas password')
  await open('/')
  const page = within(await screen.findByRole('region', { name: 'Anmelden' }))
  vi.mocked(passkeys.get).mockRejectedValueOnce(browserError('AbortError'))
  await userEvent.click(await page.findByRole('button', { name: 'Mit Passkey anmelden' }))
  expect(await page.findByRole('status')).toHaveTextContent('Abgebrochen.')
  await userEvent.click(page.getByRole('button', { name: 'Mit Passkey anmelden' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn' }))
  window.history.replaceState(null, '', '/more/account')
  window.dispatchEvent(new Event('popstate'))
  expect(await screen.findByText(/^Hinzugefügt /)).toBeInTheDocument()
  expect(card().getByRole('button', { name: 'Passkey hinzufügen' })).toBeInTheDocument()
  expect(card().getByRole('button', { name: 'Phone umbenennen' })).toBeInTheDocument()
  expect(card().getByText(/Melde dich mit Fingerabdruck, Gesicht oder Displaysperre an/)).toBeInTheDocument()
})

test("a browser without passkeys: More → Account lists them, but says it can't add one", async () => {
  const server = await withPasskeys()
  await givePasskey(server, 'ann', 'anns password')
  vi.mocked(passkeys.supported).mockReturnValue(false)
  await open('/more/account')
  await userEvent.type(await screen.findByLabelText('Username'), 'ann')
  await userEvent.type(screen.getByLabelText('Password'), 'anns password')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText("This browser can't make passkeys: add one in another browser or on another device.")).toBeInTheDocument()
  expect(card().getByRole('listitem')).toHaveTextContent(/^Phone/)
  expect(card().queryByRole('button', { name: 'Add a passkey' })).not.toBeInTheDocument()
})
