// AUTH=header in the client: the proxy in front signs people in (and out), so the app has no sign-in page, no signing
// out, no password or devices; a request without the proxy's name explains itself; More → Users without invites, roles
// or reset links (AUTH_ADMINS decides). Against the real API behind a stand-in proxy (testing/test-api.ts).
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { User } from '../../../server/platform/users.ts'
import { getAccount, resetAccount, startAccount } from '../account.ts'
import { resetQueue } from '../../offline/queue.ts'
import { Root } from '../../app/Root.tsx'
import { startHeaderTestApi } from '../../testing/test-api.ts'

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

test('signed in by the proxy: More with the account and a line instead of "Sign out"; no password, no devices', async () => {
  const server = startHeaderTestApi()
  await server.api.put('/api/setup').set('Remote-User', 'ann').send({ done: true })
  await open('/more')
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { username: 'ann', role: 'admin', auth: 'header' } }))
  expect(await screen.findByText('Signed in by your proxy: you sign out there.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  expect(screen.getByText('Name, your data')).toBeInTheDocument() // no password or devices here
  expect(screen.getByText('Accounts: disable, delete, restore')).toBeInTheDocument() // no invites or reset links

  await userEvent.click(screen.getByRole('button', { name: /^Signed in as/ }))
  expect(await screen.findByRole('region', { name: 'Your data' })).toBeInTheDocument()
  const deleting = within(screen.getByRole('region', { name: 'Delete my account' }))
  expect(deleting.queryByLabelText('Your password')).not.toBeInTheDocument() // the proxy signed her in
  expect(screen.queryByRole('region', { name: 'Password' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Signed-in devices' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Linked sign-ins' })).not.toBeInTheDocument()

  // Deleting her account (asked once more; no password): the proxy still names her, the server refuses her.
  await server.api.get('/api/me').set('Remote-User', 'bea').expect(200)
  await server.orm.em.fork().nativeUpdate(User, { username: 'bea' }, { role: 'admin' }) // (else ann is the last admin)
  await userEvent.click(deleting.getByRole('button', { name: 'Delete my account…' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete my account' }))
  expect(await screen.findByText(/This account has been deleted/)).toBeInTheDocument()
  expect(getAccount().status).toBe('signedOut')
})

test('the proxy naming nobody: no sign-in form, what to do; a disabled account: the server’s reason', async () => {
  const server = startHeaderTestApi()
  server.proxy.user = undefined
  await open('/today')
  expect(await screen.findByRole('region', { name: 'Not signed in' })).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('you may have been signed out by your proxy')
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()

  server.proxy.user = 'bea'
  await server.api.get('/api/me').set('Remote-User', 'bea').expect(200) // her account, made by her first request
  await server.orm.em.fork().nativeUpdate(User, { username: 'bea' }, { disabledAt: new Date().toISOString() })
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  await startAccount()
  expect(await screen.findByText('This account is disabled. Ask your admin.')).toBeInTheDocument()
  expect(getAccount().status).toBe('signedOut')
})

test('More → Users with the proxy: the people, disabling and deleting; no invites, roles or reset links', async () => {
  const server = startHeaderTestApi()
  await server.api.put('/api/setup').set('Remote-User', 'ann').send({ done: true })
  await server.api.get('/api/me').set('Remote-User', 'bea').expect(200)
  await open('/more/users')
  const people = within(await screen.findByRole('region', { name: 'People' }))
  const ann = within(await people.findByRole('listitem', { name: 'Admin' })) // the first admin, taken over by ann
  expect(ann.queryAllByRole('button')).toEqual([]) // one's own: the role only, which AUTH_ADMINS decides
  const bea = within(await people.findByRole('listitem', { name: 'bea' }))
  expect(bea.getAllByRole('button').map((button) => button.textContent)).toEqual(['Disable', 'Delete'])
  expect(screen.queryByRole('region', { name: 'Invite someone' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Open invites' })).not.toBeInTheDocument()
})
