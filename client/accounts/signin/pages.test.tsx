// The pages of the links (accounts/signin/SetupPage.tsx, LinkPage.tsx, InvitePage.tsx, ResetPage.tsx), against the real
// API (AUTH=accounts).
import { cleanup, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { getAccount, resetAccount, startAccount } from '../account.ts'
import { setLanguage } from '../../i18n/index.ts'
import { resetQueue } from '../../offline/queue.ts'
import { activePerson } from '../../common/person.ts'
import { Root } from '../../app/Root.tsx'
import { User } from '../../../server/platform/users.ts'
import { startAccountsTestApi } from '../../testing/test-api.ts'

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
})

async function open(path: string) {
  window.history.replaceState(null, '', path)
  render(<Root />)
  await startAccount()
}

const type = async (scope: ReturnType<typeof within>, label: string, text: string) => {
  const field = scope.getByLabelText(label)
  await userEvent.clear(field)
  if (text) await userEvent.type(field, text)
}

test('the setup link: the admin prefilled; the two passwords checked, a refused field leaves the link working; then signed in', async () => {
  const { api, setupLink } = await startAccountsTestApi() // the admin has no password yet
  const token = await setupLink()
  await open(`/setup/admin?token=${token}`)
  const form = within(await screen.findByRole('form', { name: 'Set up the admin' }))
  expect(form.getByLabelText('Username')).toHaveValue('admin')
  expect(form.getByLabelText('Name to show')).toHaveValue('Admin')

  await type(form, 'Username', 'Ann')
  await type(form, 'Name to show', 'Ann')
  await type(form, 'New password', 'correct horse battery')
  await type(form, 'New password again', 'correct horse battery!')
  await userEvent.click(form.getByRole('button', { name: 'Set up and sign in' }))
  expect(await screen.findByText('The two new passwords are not the same.')).toBeInTheDocument()

  await type(form, 'New password', 'short')
  await type(form, 'New password again', 'short')
  await userEvent.click(form.getByRole('button', { name: 'Set up and sign in' }))
  expect(await screen.findByText('The password must be at least 10 characters long.')).toBeInTheDocument()

  await type(form, 'New password', 'correct horse battery')
  await type(form, 'New password again', 'correct horse battery')
  await userEvent.click(form.getByRole('button', { name: 'Set up and sign in' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'ann', displayName: 'Ann', role: 'admin' } }))
  expect(window.location.pathname).not.toBe('/setup/admin') // the app (its first-run setup)
  expect((await api.get('/api/auth/config')).body.setupPending).toBe(false)
  await api.post('/api/auth/login').send({ username: 'ann', password: 'correct horse battery' }).expect(200)

  // The link again: the setup is done.
  window.history.replaceState(null, '', `/setup/admin?token=${token}`)
  window.dispatchEvent(new Event('popstate'))
  expect(await screen.findByText('The setup is done. Sign in instead.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Open the app' }))
  // The app: its start page, or its first-run setup (a new install), as soon as the app's check at start has answered,
  // before or after the click.
  expect(['/', '/welcome']).toContain(window.location.pathname)
})

test("a setup link that doesn't work says why and how to get a new one; offline, it says so", async () => {
  await startAccountsTestApi()
  await open('/setup/admin?token=not-a-token')
  expect(await screen.findByText('This link is not valid. Check that it was copied whole.')).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('A restart of the server prints a new setup link in its log')
  expect(screen.queryByRole('form')).not.toBeInTheDocument()
})

test('the setup page without a connection says so, and tries again', async () => {
  const { setupLink } = await startAccountsTestApi()
  const token = await setupLink()
  const online = globalThis.fetch
  vi.stubGlobal('fetch', noNetwork)
  await open(`/setup/admin?token=${token}`)
  expect(await screen.findByText('No connection to the server. Signing in needs one.')).toBeInTheDocument()
  vi.stubGlobal('fetch', online)
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('form', { name: 'Set up the admin' })).toBeInTheDocument()
})

test('a sign-in link signs in when the page opens, then a password can be set without the current one', async () => {
  const { api, signInLink } = await startAccountsTestApi({ ann: 'anns old password' })
  const token = await signInLink('ann')
  await open(`/login/link?token=${token}`)
  expect(await screen.findByText('Signed in as Ann (ann).')).toBeInTheDocument()
  expect(activePerson()?.username).toBe('ann')

  const form = within(screen.getByRole('form', { name: 'Set a password' }))
  await type(form, 'New password', 'anns new password')
  await type(form, 'New password again', 'anns new password')
  await userEvent.click(form.getByRole('button', { name: 'Set a password' }))
  expect(await screen.findByText('Password set. Other devices you were signed in on are signed out.')).toBeInTheDocument()
  await api.post('/api/auth/login').send({ username: 'ann', password: 'anns new password' }).expect(200)
  await userEvent.click(screen.getByRole('button', { name: 'Open the app' }))
  expect(window.location.pathname).not.toBe('/login/link')
})

test('"Not now" on the sign-in link\'s page opens the app, signed in', async () => {
  const { signInLink } = await startAccountsTestApi({ ann: 'anns password' })
  const token = await signInLink('ann')
  await open(`/login/link?token=${token}`)
  await userEvent.click(await screen.findByRole('button', { name: 'Not now' }))
  expect(window.location.pathname).toBe('/')
  expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'ann' } })
})

test('a sign-in link used already, in German', async () => {
  const { signInLink, api } = await startAccountsTestApi({ ann: 'anns password' })
  const token = await signInLink('ann')
  await api.post('/api/auth/link').send({ token }).expect(200)
  setLanguage('de-DE')
  await open(`/login/link?token=${token}`)
  const page = within(await screen.findByRole('region', { name: 'Mit einem Link anmelden' }))
  expect(await page.findByText('Dieser Link wurde schon benutzt. Jeder Link funktioniert nur einmal.')).toBeInTheDocument()
  expect(page.getByRole('note')).toHaveTextContent('Der Admin des Servers erstellt einen neuen mit: node server/cli.ts login-link')
})

test('the setup page in German', async () => {
  const { setupLink } = await startAccountsTestApi()
  setLanguage('de-DE')
  await open(`/setup/admin?token=${await setupLink()}`)
  const form = within(await screen.findByRole('form', { name: 'Admin einrichten' }))
  expect(form.getByLabelText('Benutzername')).toHaveValue('admin')
  expect(form.getByLabelText('Angezeigter Name')).toBeInTheDocument()
  expect(form.getByLabelText('Neues Passwort')).toBeInTheDocument()
  expect(form.getByLabelText('Neues Passwort wiederholen')).toBeInTheDocument()
  expect(form.getByRole('button', { name: 'Einrichten und anmelden' })).toBeInTheDocument()
})

test('an invite: the new person’s username, name and password; a taken username leaves it working; then their own first run', async () => {
  const { api, invite } = await startAccountsTestApi({ ann: 'anns password' })
  const token = await invite()
  await open(`/invite?token=${token}`)
  const form = within(await screen.findByRole('form', { name: 'Join Pumpernickel' }))
  expect(screen.getByText(/^You are invited\. Choose your username and password/)).toBeInTheDocument()

  await type(form, 'Username', 'ann')
  await type(form, 'Name to show', 'Bea')
  await type(form, 'New password', 'beas password!')
  await type(form, 'New password again', 'beas password!')
  await userEvent.click(form.getByRole('button', { name: 'Create my account' }))
  expect(await screen.findByText('This username is taken already. Pick another one.')).toBeInTheDocument()

  await type(form, 'Username', 'Bea')
  await userEvent.click(form.getByRole('button', { name: 'Create my account' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea', displayName: 'Bea', role: 'member' } }))
  expect(activePerson()?.username).toBe('bea')
  await vi.waitFor(() => expect(window.location.pathname).toBe('/welcome')) // her own first run
  await api.post('/api/auth/login').send({ username: 'bea', password: 'beas password!' }).expect(200)

  // The invite again: used.
  window.history.replaceState(null, '', `/invite?token=${token}`)
  window.dispatchEvent(new Event('popstate'))
  expect(await screen.findByText('This link has been used already. Each link works once.')).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('Each invite works once, for 7 days.')
})

test('an admin’s invite says so; an invite that doesn’t work says why, in German too', async () => {
  const { invite } = await startAccountsTestApi({ ann: 'anns password' })
  await open(`/invite?token=${await invite('admin')}`)
  expect(await screen.findByText(/^You are invited as an admin\./)).toBeInTheDocument()
  cleanup()
  setLanguage('de-DE')
  await open('/invite?token=not-a-token')
  expect(await screen.findByText('Dieser Link ist nicht gültig. Prüf, ob er vollständig kopiert wurde.')).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('Jede Einladung funktioniert einmal, 7 Tage lang.')
  expect(screen.queryByRole('form')).not.toBeInTheDocument()
})

test('a reset link: whose it is; a new password twice, signed in here and out everywhere else; once', async () => {
  const { api, resetLink } = await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' })
  const phone = String((await api.post('/api/auth/login').send({ username: 'bea', password: 'beas password' })).headers['set-cookie']).split(';')[0]
  const token = await resetLink('bea')
  await open(`/reset?token=${token}`)
  const form = within(await screen.findByRole('form', { name: 'Set a new password' }))
  expect(screen.getByText('For Bea (bea). Then you are signed in here, and signed out on every other device.')).toBeInTheDocument()
  await type(form, 'New password', 'beas new password')
  await type(form, 'New password again', 'beas new passwort')
  await userEvent.click(form.getByRole('button', { name: 'Set the password and sign in' }))
  expect(await screen.findByText('The two new passwords are not the same.')).toBeInTheDocument()
  await type(form, 'New password again', 'beas new password')
  await userEvent.click(form.getByRole('button', { name: 'Set the password and sign in' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'bea' } }))
  await api.get('/api/me').set('Cookie', phone).expect(401)
  await api.post('/api/auth/login').send({ username: 'bea', password: 'beas new password' }).expect(200)

  window.history.replaceState(null, '', `/reset?token=${token}`)
  window.dispatchEvent(new Event('popstate'))
  expect(await screen.findByText('This link has been used already. Each link works once.')).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('Each reset link works once, for 24 hours. Ask your admin for a new one.')
})

test('signing in to a disabled account with the right password says so (a wrong one: the usual answer)', async () => {
  const { orm, ids } = await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' })
  await orm.em.fork().nativeUpdate(User, { id: ids.bea }, { disabledAt: new Date().toISOString() })
  await open('/')
  const form = within(await screen.findByRole('form', { name: 'Sign in' }))
  await type(form, 'Username', 'bea')
  await type(form, 'Password', 'not her password')
  await userEvent.click(form.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('Wrong username or password.')).toBeInTheDocument()
  await type(form, 'Password', 'beas password')
  await userEvent.click(form.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('This account is disabled. Ask your admin.')).toBeInTheDocument()
  expect(getAccount()).toMatchObject({ status: 'signedOut' })
})
