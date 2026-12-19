// More → Users (an admin's): inviting, the open invites, the people and what an admin does with an account; against
// the real API with sign-in (AUTH=accounts).
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { signedInCookie } from '../../server/testing/test-databases.ts'
import { User } from '../../server/platform/users.ts'
import { resetAccount, signIn, startAccount } from './account.ts'
import { setLanguage } from '../i18n/index.ts'
import { resetQueue } from '../offline/queue.ts'
import { Root } from '../app/Root.tsx'
import { startAccountsTestApi } from '../testing/test-api.ts'
import { settleRequests } from '../testing/test-requests.ts'

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
})

/** username signed in (ann: the admin; bea: a member), the setup done, at path. */
async function signedInAt(username: 'ann' | 'bea', path: string) {
  const server = await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' })
  for (const id of Object.values(server.ids))
    await server.api
      .put('/api/setup')
      .set('Cookie', await signedInCookie(server.orm, id))
      .send({ done: true })
  await server.orm.em.fork().nativeUpdate(User, {}, { lastSignInAt: null })
  window.history.replaceState(null, '', path)
  render(<Root />)
  await startAccount()
  await signIn(username, `${username}s password`)
  return server
}

const region = (name: string) => screen.findByRole('region', { name })
const person = async (name: string) => within(await within(await region('People')).findByRole('listitem', { name }))

test('More shows Users to an admin only; a member at its address sees More', async () => {
  await signedInAt('bea', '/more/users')
  expect(await screen.findByRole('button', { name: /^Settings/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Users/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'People' })).not.toBeInTheDocument()
})

test('inviting: a role and for whom; the link shown once; the open invite listed, then withdrawn', async () => {
  await signedInAt('ann', '/more')
  await userEvent.click(await screen.findByRole('button', { name: /^Users/ }))
  expect(window.location.pathname).toBe('/more/users')
  expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()

  const invite = await region('Invite someone')
  await userEvent.click(within(invite).getByRole('radio', { name: /^Admin/ }))
  await userEvent.type(within(invite).getByLabelText('For whom (optional)'), 'For Cid')
  await userEvent.click(within(invite).getByRole('button', { name: 'Make an invite link' }))
  const link = await within(invite).findByLabelText('The link')
  expect((link as HTMLInputElement).value).toMatch(/^http:\/\/localhost(:\d+)?\/invite\?token=[\w-]{43}$/)
  expect(within(invite).getByRole('note')).toHaveTextContent('Shown only now: copy it and send it to them')

  const open = within(await region('Open invites'))
  expect(await open.findByText('For Cid')).toBeInTheDocument()
  expect(open.getByText(/^Admin · until .* · by ann$/)).toBeInTheDocument()
  expect(open.queryByText(String((link as HTMLInputElement).value))).not.toBeInTheDocument()
  await userEvent.click(within(invite).getByRole('button', { name: 'Done' }))
  expect(within(invite).queryByLabelText('The link')).not.toBeInTheDocument()

  await userEvent.click(open.getByRole('button', { name: 'Withdraw the invite For Cid' }))
  expect(await open.findByText('No open invites.')).toBeInTheDocument()
})

test('the people: roles and states; disabling and deleting are asked first; undoing; a reset link once; the last admin kept', async () => {
  await signedInAt('ann', '/more/users')
  const ann = await person('Ann')
  expect(ann.getByText('You')).toBeInTheDocument()
  expect(ann.getByText('Admin')).toBeInTheDocument()
  expect(ann.getByText(/^Joined .* · last signed in /)).toBeInTheDocument()
  expect(ann.getAllByRole('button').map((button) => button.textContent)).toEqual(['Make member']) // one's own: the role only
  let bea = await person('Bea')
  expect(bea.getByText(/^Joined .* · never signed in$/)).toBeInTheDocument()
  expect(bea.getAllByRole('button').map((button) => button.textContent)).toEqual(['Make admin', 'Reset link', 'Disable', 'Delete'])

  // The last admin can't step down: the server's reason, under her.
  await userEvent.click(ann.getByRole('button', { name: 'Make member' }))
  const ask = within(await screen.findByRole('alertdialog', { name: 'Make yourself a member?' }))
  await userEvent.click(ask.getByRole('button', { name: 'Make member' }))
  expect(await ann.findByText('Then nobody could sign in as an admin. Make someone else an admin first.')).toBeInTheDocument()

  // A reset link, shown once under her.
  await userEvent.click(bea.getByRole('button', { name: 'Reset link' }))
  expect(((await bea.findByLabelText('The link')) as HTMLInputElement).value).toMatch(/^http:\/\/localhost(:\d+)?\/reset\?token=[\w-]{43}$/)
  expect(bea.getByRole('note')).toHaveTextContent('Shown only now: copy it and send it to Bea.')
  await userEvent.click(bea.getByRole('button', { name: 'Done' }))

  // Disable: asked, then the badge; enable again.
  await userEvent.click(bea.getByRole('button', { name: 'Disable' }))
  let dialog = within(await screen.findByRole('alertdialog', { name: 'Disable Bea?' }))
  expect(dialog.getByText(/signed out on every device at once/)).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Disable' }))
  expect(await bea.findByText('Disabled')).toBeInTheDocument()
  expect(bea.getAllByRole('button').map((button) => button.textContent)).toEqual(['Enable', 'Make admin', 'Delete'])
  await userEvent.click(bea.getByRole('button', { name: 'Enable' }))
  await vi.waitFor(() => expect(bea.queryByText('Disabled')).not.toBeInTheDocument())

  // Delete: asked, then the date its data goes; undone.
  await userEvent.click(bea.getByRole('button', { name: 'Delete' }))
  dialog = within(await screen.findByRole('alertdialog', { name: 'Delete Bea?' }))
  expect(dialog.getByText(/After 30 days the account and all its data are removed for good/)).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
  expect(await bea.findByText('Deleted')).toBeInTheDocument()
  expect(bea.getByText(/^Its data is removed on .*, unless you undo the delete before\.$/)).toBeInTheDocument()
  expect(bea.getAllByRole('button').map((button) => button.textContent)).toEqual(['Undo delete'])
  await userEvent.click(bea.getByRole('button', { name: 'Undo delete' }))
  await vi.waitFor(() => expect(bea.queryByText('Deleted')).not.toBeInTheDocument())

  // Make admin: then Ann may step down.
  await userEvent.click(bea.getByRole('button', { name: 'Make admin' }))
  await userEvent.click(within(await screen.findByRole('alertdialog', { name: 'Make Bea an admin?' })).getByRole('button', { name: 'Make admin' }))
  bea = await person('Bea')
  expect(await bea.findByText('Admin')).toBeInTheDocument()
})

test("more than 15 minutes after signing in, an invite or a reset link asks the admin's password first (a wrong one refused)", async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  try {
    await signedInAt('ann', '/more/users')
    vi.setSystemTime(Date.now() + 16 * 60_000)
    const invite = within(await region('Invite someone'))
    await userEvent.click(invite.getByRole('button', { name: 'Make an invite link' }))
    const field = await invite.findByLabelText('Your password')
    expect(invite.getByText('You signed in more than 15 minutes ago, or the app was switched to you since: to be sure it is you.')).toBeInTheDocument()
    expect(invite.queryByRole('alert')).not.toBeInTheDocument() // (asked, not an error)
    await userEvent.type(field, 'not her password')
    await userEvent.click(invite.getByRole('button', { name: 'Make an invite link' }))
    expect(await invite.findByRole('alert')).toHaveTextContent('The current password is wrong.')
    await userEvent.clear(field)
    await userEvent.type(field, 'anns password')
    await userEvent.click(invite.getByRole('button', { name: 'Make an invite link' }))
    expect(await invite.findByLabelText('The link')).toBeInTheDocument()

    // A reset link for Bea: the same, under her name.
    const bea = await person('Bea')
    await userEvent.click(bea.getByRole('button', { name: 'Reset link' }))
    await userEvent.type(await bea.findByLabelText('Your password'), 'anns password')
    await userEvent.click(bea.getByRole('button', { name: 'Make the link' }))
    expect(await bea.findByLabelText('The link')).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

test('Users in German', async () => {
  await signedInAt('ann', '/more/users')
  await region('People')
  await settleRequests() // (the start's GET /api/settings, which would set the language back)
  setLanguage('de-DE')
  expect(await screen.findByRole('heading', { level: 1, name: 'Personen' })).toBeInTheDocument()
  const invite = await region('Jemanden einladen')
  expect(within(invite).getByRole('radio', { name: /^Mitglied/ })).toBeChecked()
  expect(within(invite).getByRole('button', { name: 'Einladungslink erstellen' })).toBeInTheDocument()
  expect(within(await region('Offene Einladungen')).getByText('Keine offenen Einladungen.')).toBeInTheDocument()
  const bea = within(within(await region('Personen')).getByRole('listitem', { name: 'Bea' }))
  expect(bea.getAllByRole('button').map((button) => button.textContent)).toEqual(['Zum Admin machen', 'Link zum Zurücksetzen', 'Sperren', 'Löschen'])
  expect(bea.getByText(/^Dabei seit .* · nie angemeldet$/)).toBeInTheDocument()
})
