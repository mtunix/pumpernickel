// Signing in with an OpenID Connect provider, as the pages show it (SignInPage, InvitePage, SetupPage, More → Account):
// against the real API with OIDC, whose provider is the tests' own on this machine (server/auth/fake-oidc.ts). The
// browser's trip to the provider and back is done by hand: the page asks to leave (away.to), the test asks the
// provider (who signs in whoever the test says) and then the server's callback, and opens the page it sends back to.
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { startFakeProvider, type FakeProvider, type ProviderUser } from '../../../server/auth/fake-oidc.ts'
import { authSettings } from '../../../server/auth/settings.ts'
import { Identity } from '../../../server/auth/entities.ts'
import { signedInCookie } from '../../../server/testing/test-databases.ts'
import { User } from '../../../server/platform/users.ts'
import { away, getAccount, resetAccount, startAccount } from '../account.ts'
import { setLanguage } from '../../i18n/index.ts'
import { resetQueue } from '../../offline/queue.ts'
import { notifySynced } from '../../offline/status.ts'
import { Root } from '../../app/Root.tsx'
import { startAccountsTestApi } from '../../testing/test-api.ts'

let provider: FakeProvider
beforeAll(async () => {
  provider = await startFakeProvider('pumpernickel', 'client secret')
})
afterAll(() => provider.close())

let left: string[]
beforeEach(async () => {
  // jsdom's ArrayBuffer and Uint8Array are another realm's than Node's Web Crypto answers with, which the OIDC library
  // (on the server's side, in this process) checks with instanceof: Node's own for these tests, as on the real server.
  vi.stubGlobal('ArrayBuffer', Buffer.alloc(0).buffer.constructor)
  vi.stubGlobal('Uint8Array', Object.getPrototypeOf(Buffer.prototype).constructor)
  Object.assign(provider.behave, { user: undefined, down: false })
  resetAccount()
  await resetQueue()
  localStorage.clear()
  left = []
  vi.spyOn(away, 'to').mockImplementation((url) => void left.push(url))
})

const oidc = (env: Record<string, string> = {}) =>
  authSettings({
    OIDC_ISSUER: provider.issuer,
    OIDC_CLIENT_ID: 'pumpernickel',
    OIDC_CLIENT_SECRET: 'client secret',
    OIDC_NAME: 'Example ID',
    PUBLIC_URL: 'http://pn.test',
    ...env,
  })

/** The page at path, as a browser opens it (a new start of the app). */
async function open(path: string) {
  cleanup()
  resetAccount()
  window.history.replaceState(null, '', path)
  render(<Root />)
  await startAccount()
}

/**
 * The browser at the provider (user signs in there; none: cancels) and back at the server's callback; then the page
 * the callback sends it to. Answers that page's address.
 */
async function atProvider(user: ProviderUser | undefined) {
  await vi.waitFor(() => expect(left).toHaveLength(1))
  provider.behave.user = user
  const authorize = await fetch(left.pop()!, { redirect: 'manual' })
  const back = new URL(authorize.headers.get('location')!)
  const callback = await fetch(back.pathname + back.search) // the test API's fetch: with the device's cookies
  expect(callback.status).toBe(302)
  const location = callback.headers.get('location')!
  await open(location)
  return location
}

const ann: ProviderUser = { sub: 'sub-ann', email: 'ann@example.com', name: 'Ann A.', preferred_username: 'ann' }

async function linkAnn(server: Awaited<ReturnType<typeof startAccountsTestApi>>) {
  await server.orm.em.fork().insert(Identity, {
    id: crypto.randomUUID(),
    provider: provider.issuer,
    subject: ann.sub,
    personId: server.ids.ann,
    email: ann.email,
    createdAt: new Date().toISOString(),
  })
}

test('the sign-in page: the password and the provider’s button; with it, back signed in; a login without an account says to ask for an invite', async () => {
  const server = await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc() })
  await linkAnn(server)
  await open('/today')
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in with Example ID' }))
  expect(await atProvider({ sub: 'sub-nobody', email: 'nobody@example.com' })).toBe('/?oidc=not-invited')
  expect(await screen.findByText(/This login has no account here\. Ask your admin for an invite/)).toBeInTheDocument()
  expect(window.location.search).toBe('') // a reload doesn't show it again
  expect(screen.getByLabelText('Password')).toBeInTheDocument()

  await userEvent.click(await screen.findByRole('button', { name: 'Sign in with Example ID' }))
  expect(await atProvider(undefined)).toBe('/?oidc=cancelled')
  expect(await screen.findByText('Signing in was cancelled at the provider.')).toBeInTheDocument()

  window.history.replaceState(null, '', '/today')
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in with Example ID' }))
  expect(await atProvider(ann)).toBe('/today') // back where the page was
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'ann' } }))
})

test('PASSWORD_LOGIN=false: only the provider’s button; a provider that can’t be reached: the button off, and why', async () => {
  provider.behave.down = true
  await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc({ PASSWORD_LOGIN: 'false' }) })
  await open('/')
  const button = await screen.findByRole('button', { name: 'Sign in with Example ID' })
  expect(button).toBeDisabled()
  expect(screen.getByText("Example ID can't be reached right now. Try again in a while.")).toBeInTheDocument()
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
  expect(screen.queryByText('Signing in with a password is switched off on this server.')).not.toBeInTheDocument()
})

test('a provider that can be reached again: the button works without a reload', async () => {
  provider.behave.down = true
  await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc() })
  const every = vi.spyOn(window, 'setInterval')
  await open('/')
  const button = await screen.findByRole('button', { name: 'Sign in with Example ID' })
  expect(button).toBeDisabled()
  // The page asks again every 10 s; the server tries the provider again after 30.
  await vi.waitFor(() => expect(every.mock.calls.map(([, ms]) => ms)).toContain(10_000))
  const askAgain = every.mock.calls.find(([, ms]) => ms === 10_000)![0] as () => void
  provider.behave.down = false
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 30_001 })
  act(askAgain)
  await vi.waitFor(() => expect(button).toBeEnabled())
  expect(screen.queryByText(/can't be reached/)).not.toBeInTheDocument()
})

test('an invite completed with the provider: the account made from the login, signed in; with PASSWORD_LOGIN=false the only way', async () => {
  const server = await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc({ PASSWORD_LOGIN: 'false' }) })
  const token = await server.invite()
  await open(`/invite?token=${token}`)
  await userEvent.click(await screen.findByRole('button', { name: 'Sign up with Example ID' }))
  expect(screen.queryByRole('form')).not.toBeInTheDocument() // no password form
  expect(await atProvider({ sub: 'sub-cid', email: 'cid@example.com', name: 'Cid C.', preferred_username: 'Cid' })).toBe('/')
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'cid', displayName: 'Cid C.', role: 'member' } }))
})

test('the setup link completed with the provider: the admin, named from the login, signed in', async () => {
  const server = await startAccountsTestApi({}, { auth: oidc() }) // the admin has no password yet
  await open(`/setup/admin?token=${await server.setupLink()}`)
  expect(await screen.findByRole('form', { name: 'Set up the admin' })).toBeInTheDocument() // the password's way too
  await userEvent.click(await screen.findByRole('button', { name: 'Set up with Example ID' }))
  expect(await atProvider(ann)).toBe('/')
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'ann', displayName: 'Ann A.', role: 'admin' } }))
})

test('More → Account: linking the login (the password asked 16 minutes after signing in; the provider, then back with what came of it), unlinking it; the last way in stays', async () => {
  const server = await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc() })
  await server.api
    .put('/api/setup')
    .set('Cookie', await signedInCookie(server.orm, server.ids.ann))
    .send({ done: true })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  onTestFinished(() => void vi.useRealTimers())
  await open('/more/account')
  const form = within(await screen.findByRole('form', { name: 'Sign in' }))
  await userEvent.type(form.getByLabelText('Username'), 'ann')
  await userEvent.type(form.getByLabelText('Password'), 'anns password')
  await userEvent.click(form.getByRole('button', { name: 'Sign in' }))
  const card = within(await screen.findByRole('region', { name: 'Linked sign-ins' }))
  expect(await card.findByText('No Example ID login is linked.')).toBeInTheDocument()
  vi.setSystemTime(Date.now() + 16 * 60_000)
  expect(card.queryByLabelText('Your password')).not.toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Link my Example ID login' }))
  await userEvent.type(await card.findByLabelText('Your password'), 'anns password')
  expect(left).toEqual([])
  await userEvent.click(card.getByRole('button', { name: 'Link my Example ID login' }))
  expect(await atProvider(ann)).toBe('/more/account?oidc=linked')
  const linked = within(await screen.findByRole('region', { name: 'Linked sign-ins' }))
  expect(await linked.findByText('Your login is linked: you can sign in with it now.')).toBeInTheDocument()
  expect(await linked.findByText('ann@example.com')).toBeInTheDocument()
  expect(window.location.pathname + window.location.search).toBe('/more/account')

  // Without a password it is the last way in: no unlinking. With one, unlinked.
  const { passwordHash } = await server.orm.em.fork().findOneOrFail(User, { id: server.ids.ann })
  await server.orm.em.fork().nativeUpdate(User, { id: server.ids.ann }, { passwordHash: null })
  await open('/more/account')
  const last = within(await screen.findByRole('region', { name: 'Linked sign-ins' }))
  expect(await last.findByText(/Your last way to sign in/)).toBeInTheDocument()
  expect(last.queryByRole('button', { name: 'Unlink ann@example.com' })).not.toBeInTheDocument()
  await server.orm.em.fork().nativeUpdate(User, { id: server.ids.ann }, { passwordHash })
  await open('/more/account')
  const again = within(await screen.findByRole('region', { name: 'Linked sign-ins' }))
  await userEvent.click(await again.findByRole('button', { name: 'Unlink ann@example.com' }))
  expect(await again.findByText('No Example ID login is linked.')).toBeInTheDocument()
})

test('More → Account: why an unlink was refused is gone once linking starts', async () => {
  const server = await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc() })
  await linkAnn(server)
  await server.api
    .put('/api/setup')
    .set('Cookie', await signedInCookie(server.orm, server.ids.ann))
    .send({ done: true })
  await open('/more/account')
  const form = within(await screen.findByRole('form', { name: 'Sign in' }))
  await userEvent.type(form.getByLabelText('Username'), 'ann')
  await userEvent.type(form.getByLabelText('Password'), 'anns password')
  await userEvent.click(form.getByRole('button', { name: 'Sign in' }))
  const card = within(await screen.findByRole('region', { name: 'Linked sign-ins' }))
  const unlink = await card.findByRole('button', { name: 'Unlink ann@example.com' })
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(unlink)
  expect(await card.findByRole('alert')).toHaveTextContent("You're offline. This needs a connection.")

  // Unlinked on another device meanwhile, and this page read again.
  await server.orm.em.fork().nativeDelete(Identity, { personId: server.ids.ann })
  vi.stubGlobal('fetch', toApi)
  act(() => notifySynced())
  await userEvent.click(await card.findByRole('button', { name: 'Link my Example ID login' }))
  await vi.waitFor(() => expect(left).toHaveLength(1))
  expect(card.queryByRole('alert')).not.toBeInTheDocument()
})

test('"Sign in again" with the provider (a first password, 16 minutes after signing in): the provider is asked to ask anew; one that doesn\'t is refused as stale; then the password is set', async () => {
  const server = await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc() })
  await server.api
    .put('/api/setup')
    .set('Cookie', await signedInCookie(server.orm, server.ids.ann))
    .send({ done: true })
  await linkAnn(server)
  await server.orm.em.fork().nativeUpdate(User, { id: server.ids.ann }, { passwordHash: null })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  try {
    await open('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in with Example ID' }))
    await atProvider(ann)
    vi.setSystemTime(Date.now() + 16 * 60_000)
    await open('/more/account')
    const setPassword = async () => {
      const form = within(await screen.findByRole('form', { name: 'Password' }))
      await userEvent.type(form.getByLabelText('New password'), 'anns first password')
      await userEvent.type(form.getByLabelText('New password again'), 'anns first password')
      await userEvent.click(form.getByRole('button', { name: 'Change password' }))
      return form
    }
    let form = await setPassword()
    const again = within(
      await form.findByRole('group', {
        name: 'You signed in more than 15 minutes ago, or the app was switched to you since: sign in again first, then set it.',
      }),
    )
    // A provider that keeps its session of before: refused, back here with why.
    provider.behave.ignoresPrompt = true
    await userEvent.click(again.getByRole('button', { name: 'Sign in again with Example ID' }))
    await vi.waitFor(() => expect(left).toHaveLength(1))
    expect(new URL(left[0]).searchParams.get('prompt')).toBe('login')
    expect(new URL(left[0]).searchParams.get('max_age')).toBe('0')
    expect(await atProvider(ann)).toBe('/more/account?oidc=stale')
    expect(await screen.findByText(/The provider didn't ask you to sign in anew/)).toBeInTheDocument()
    // One that asks anew: signed in again, back at the page; the password is set now.
    provider.behave.ignoresPrompt = false
    form = await setPassword()
    await userEvent.click(within(await form.findByRole('group')).getByRole('button', { name: 'Sign in again with Example ID' }))
    expect(await atProvider(ann)).toBe('/more/account')
    form = await setPassword()
    expect(await form.findByRole('status')).toHaveTextContent('Password changed.')
  } finally {
    provider.behave.ignoresPrompt = undefined
  }
})

test('the provider’s words in German: the button, what the callback said', async () => {
  await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc() })
  window.history.replaceState(null, '', '/?oidc=not-invited')
  setLanguage('de-DE') // (with nobody signed in: the device's)
  render(<Root />)
  await startAccount()
  expect(await screen.findByRole('button', { name: 'Mit Example ID anmelden' })).toBeEnabled()
  expect(screen.getByText(/Zu dieser Anmeldung gibt es hier kein Konto/)).toBeInTheDocument()
})

test('PASSWORD_LOGIN=false: More → Account without the password card; the only login is the last way in', async () => {
  const server = await startAccountsTestApi({ ann: 'anns password' }, { auth: oidc({ PASSWORD_LOGIN: 'false' }) })
  await linkAnn(server)
  await server.api
    .put('/api/setup')
    .set('Cookie', await signedInCookie(server.orm, server.ids.ann))
    .send({ done: true })
  await open('/more/account')
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in with Example ID' }))
  expect(await atProvider(ann)).toBe('/more/account')
  const card = within(await screen.findByRole('region', { name: 'Linked sign-ins' }))
  expect(await card.findByText(/Your last way to sign in/)).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Password' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Signed-in devices' })).toBeInTheDocument()
})
