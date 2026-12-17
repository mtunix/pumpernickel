// The pages of the links (signin/SetupPage.tsx, signin/LinkPage.tsx), against the real API (AUTH=accounts).
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { getAccount, resetAccount, startAccount } from '../account.ts'
import { setLanguage } from '../i18n/index.ts'
import { resetQueue } from '../offline/queue.ts'
import { activePerson } from '../person.ts'
import { Root } from '../Root.tsx'
import { startAccountsTestApi } from '../test-api.ts'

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
  expect(window.location.pathname).toBe('/')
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
