// The account switcher (Switcher.tsx, account.ts; server/auth/switch.ts) against the real API, several people on one
import { writes } from '../offline/writes.ts'
// device (the test API's one cookie jar): switching with and without a PIN, the lockout, the changes waiting per
// person (sent only as theirs, once they use the app again), Lock and the chooser, Add person, signing someone else
// out, no connection, the other tabs (BroadcastChannel), nothing of the person before left in the page or the
// modules, the PIN card, German.
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { fakeAuthenticator } from '../../server/auth/fake-authenticator.ts'
import { authSettings } from '../../server/auth/settings.ts'
import { Passkey } from '../../server/auth/entities.ts'
import { signedInCookie } from '../../server/testing/test-databases.ts'
import { addPasskey, getAccount, resetAccount, signIn, signOut, startAccount, switchTo, waitingChangesOf } from './account.ts'
import { api } from '../common/api.ts'
import { applySettings, type AppSettings } from '../app/app-settings.ts'
import { localToday } from '../common/dates.ts'
import { getLanguageSetting, setLanguage } from '../i18n/index.ts'
import { databaseName, databasePerson, setDatabasePerson } from '../offline/idb.ts'
import { offlineAnswer } from '../offline/local-data.ts'
import { flush, pendingWrites, queueLoaded, resetQueue, resumeSync, unloadQueue } from '../offline/queue.ts'
import { getStatus } from '../offline/status.ts'
import { activePerson, personalKey, setActivePerson } from '../common/person.ts'
import { Root } from '../app/Root.tsx'
import { passkeys } from './signin/webauthn.ts'
import { startAccountsTestApi } from '../testing/test-api.ts'
import { getThemeId } from '../common/theme.ts'
import { getUnits } from '../common/units.ts'
import { changeRest, getRest, setRest, storedRestTimer } from '../training/rest-state.ts'

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
  for (const db of await indexedDB.databases())
    if (db.name !== databaseName('tests')) await new Promise((resolve) => (indexedDB.deleteDatabase(db.name!).onsuccess = resolve))
})

/**
 * The test API with ann (the admin), bea and cid, their setup done (env: its settings, e.g. passkeys); the app, and
 * the people named signed in on this device one after the other (the last one using it). Also: what the server has as
 * someone's weigh-in, every request the page sends (method, path, whose), and the switch between it and no network.
 */
async function device(names: string[], env: Record<string, string> = {}) {
  const server = await startAccountsTestApi({ ann: 'anns password', bea: 'beas password', cid: 'cids password' }, { auth: authSettings(env) })
  for (const id of Object.values(server.ids))
    await server.api
      .put('/api/setup')
      .set('Cookie', await signedInCookie(server.orm, id))
      .send({ done: true })
      .expect(200)
  const online = globalThis.fetch
  const sent: string[] = []
  const recording = (url: string, init: RequestInit = {}) => {
    sent.push(`${init.method ?? 'GET'} ${url} ${new Headers(init.headers).get('X-Pumpernickel-Person') ?? 'nobody'}`)
    return online(url, init)
  }
  vi.stubGlobal('fetch', recording)
  render(<Root />)
  await startAccount()
  for (const name of names) await act(() => signIn(name, `${name}s password`))
  const weighIn = async (username: string, date = '2026-11-10') =>
    (await server.api.get(`/api/weight/${date}`).set('Cookie', await signedInCookie(server.orm, server.ids[username]))).body?.weighIn ?? null
  const setPin = async (username: string, pin: string) =>
    server.api
      .put('/api/me/pin')
      .set('Cookie', await signedInCookie(server.orm, server.ids[username]))
      .send({ pin })
      .expect(204)
  return { ...server, sent, weighIn, setPin, goOffline: () => vi.stubGlobal('fetch', noNetwork), goOnline: () => vi.stubGlobal('fetch', recording) }
}

/** The header's button, then its sheet ("Who's using this?"). */
async function openSwitcher(now: string) {
  await userEvent.click(await screen.findByRole('button', { name: `Who's using this? Now: ${now}` }))
  return within(await screen.findByRole('dialog', { name: "Who's using this?" }))
}

/** The people of a list as it shows them: initials, name, a badge, username (and changes waiting). */
/** The row of the person named in a list. */
const row = (list: ReturnType<typeof within>, name: string) =>
  within(list.getAllByRole('listitem').find((item: HTMLElement) => item.querySelector('button')!.textContent!.includes(name))!)

const rows = (list: ReturnType<typeof within>) => list.getAllByRole('listitem').map((item: HTMLElement) => item.querySelector('button')!.textContent)

const databases = async () =>
  (await indexedDB.databases())
    .map((db) => db.name!)
    .filter((name) => name !== databaseName('tests'))
    .sort()
const peopleOnDevice = async () => (await (await fetch('/api/auth/device')).json()).people.map((person: { username: string }) => person.username)

test('Ann and Bea on one device: the switcher lists both; a tap switches to Ann (no PIN), her app at Today, nothing of Bea left in the page or the modules', async () => {
  const today = localToday()
  const { ids, api: server, orm, goOffline, goOnline } = await device(['ann', 'bea'])
  await server
    .put(`/api/weights/${today}`)
    .set('Cookie', await signedInCookie(orm, ids.ann))
    .send({ kg: 80.2 })
    .expect(200)
  // Bea's things: a weigh-in today (on her Today page), her foods saved for offline use, a change waiting, settings.
  await api.send(writes.weighIn({ date: today }, 61.7))
  await api.post('/api/your-foods', { name: 'Beas Skyr', unit: 'g', nutrients: { kcal: 76 } })
  await api.get('/api/your-foods')
  expect(await offlineAnswer('/api/your-foods')).toMatchObject([{ name: 'Beas Skyr' }])
  cleanup()
  render(<Root />)
  expect(await screen.findByDisplayValue('61.7')).toBeInTheDocument()
  expect(await api.get(`/api/weight/${today}`)).toMatchObject({ weighIn: 61.7 })
  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 62))
  goOnline()
  expect(getStatus().pending).toBe(1)
  applySettings(await api.put<AppSettings>('/api/settings', { units: 'imperial', language: 'de-DE', theme: 'rye-field', restTimer: 'sound' }))
  expect([getUnits(), getLanguageSetting(), getThemeId(), storedRestTimer()]).toEqual(['imperial', 'de-DE', 'rye-field', 'sound'])
  const rest = { exerciseId: 1, date: today, startedAt: Date.now(), seconds: 600, usual: 600 } // under way after a set
  setRest(rest)
  window.history.replaceState(null, '', '/more/settings')
  setLanguage('en-GB') // (the sheet's texts in English for the test; German: below)

  const sheet = await openSwitcher('Bea')
  const list = within(sheet.getByRole('list', { name: "Who's using this?" }))
  expect(rows(list)).toEqual(['AAnnann', 'BBeaUsing it nowbea'])
  await userEvent.click(list.getByRole('button', { name: 'Switch to Ann' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.ann } }))
  expect(window.location.pathname).toBe('/') // no page address of Bea's stays
  expect(await screen.findByRole('button', { name: "Who's using this? Now: Ann" })).toBeInTheDocument()

  // The modules: Ann's person, database, preferences; nothing of Bea's answers, foods or queue.
  expect(activePerson()?.id).toBe(ids.ann)
  expect(databasePerson()).toBe(ids.ann)
  expect([getUnits(), getLanguageSetting(), getThemeId(), storedRestTimer()]).toEqual(['metric', 'auto', 'pumpernickel', 'silent'])
  expect(getRest()).toBeNull()
  changeRest(rest, null) // Bea's page, ending her rest a moment late, ends it for nobody
  expect(JSON.parse(localStorage.getItem(personalKey(ids.bea, 'rest'))!)).toEqual(rest)
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  expect(getStatus()).toMatchObject({ pending: 0, failed: null, stale: false })
  expect(await offlineAnswer('/api/your-foods')).toBeUndefined()
  goOffline()
  await expect(api.get(`/api/weight/${today}`)).rejects.toThrow() // not Bea's answer of before (common/api.ts seen)
  goOnline()
  // The page: Ann's weigh-in today; Bea's is nowhere.
  expect(await screen.findByDisplayValue('80.2')).toBeInTheDocument()
  expect(screen.queryByDisplayValue('61.7')).not.toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/61[.,]7/)
  expect(document.body.textContent).not.toContain('Beas Skyr')
})

test('a PIN: asked before switching, a wrong one says how many tries are left, the right one switches; the fifth wrong one signs them out here', async () => {
  const { ids, setPin, goOffline, goOnline } = await device(['ann', 'cid', 'bea'])
  await setPin('ann', '4711')
  await setPin('cid', '1357')

  let sheet = await openSwitcher('Bea')
  expect(row(sheet, 'Ann').getByRole('img', { name: 'Has a PIN' })).toBeInTheDocument()
  await userEvent.click(sheet.getByRole('button', { name: 'Switch to Ann' }))
  const pinForm = within(sheet.getByRole('form', { name: "Ann's PIN" }))
  const field = pinForm.getByLabelText("Ann's PIN")
  expect(field).toHaveAttribute('inputmode', 'numeric')
  expect(field).toHaveAttribute('autocomplete', 'off')
  await userEvent.type(field, '0000')
  await userEvent.click(pinForm.getByRole('button', { name: 'Switch' }))
  expect(await pinForm.findByText('Wrong PIN. 4 tries left.')).toBeInTheDocument()
  expect(getAccount()).toMatchObject({ me: { id: ids.bea } })
  await userEvent.type(field, '4711')
  await userEvent.click(pinForm.getByRole('button', { name: 'Switch' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ me: { id: ids.ann } }))
  // Ann makes a change offline, then Bea uses the app again.
  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  goOnline()
  await act(() => switchTo(ids.bea))

  // Five wrong ones for Ann: signed out here; her waiting change is kept (sent when she signs in here again).
  sheet = await openSwitcher('Bea')
  expect(await row(sheet, 'Ann').findByText(/1 change waiting/)).toBeInTheDocument()
  for (let i = 0; i < 5; i++) {
    if (!sheet.queryByRole('form', { name: "Ann's PIN" })) await userEvent.click(sheet.getByRole('button', { name: 'Switch to Ann' }))
    const form = within(sheet.getByRole('form', { name: "Ann's PIN" }))
    await userEvent.type(form.getByLabelText("Ann's PIN"), '9999')
    await userEvent.click(form.getByRole('button', { name: 'Switch' }))
    if (i < 4) expect(await form.findByText(i === 3 ? 'Wrong PIN. One try left.' : `Wrong PIN. ${4 - i} tries left.`)).toBeInTheDocument()
  }
  expect(await sheet.findByText('Signed out on this device after 5 wrong PINs: sign in again.')).toBeInTheDocument()
  expect(sheet.getByRole('note')).toHaveTextContent("Ann's waiting changes stay on this device: they are sent when Ann signs in here again.")
  await vi.waitFor(() => expect(rows(sheet)).toEqual(['CCidcid', 'BBeaUsing it nowbea']))
  expect(await databases()).toContain(databaseName(ids.ann))
  expect(await peopleOnDevice()).toEqual(['cid', 'bea'])

  // Five wrong ones for Cid, with nothing waiting: her data on this device goes.
  expect(await databases()).toContain(databaseName(ids.cid))
  localStorage.setItem(personalKey(ids.cid, 'units'), 'imperial')
  for (let i = 0; i < 5; i++) {
    if (!sheet.queryByRole('form', { name: "Cid's PIN" })) await userEvent.click(sheet.getByRole('button', { name: 'Switch to Cid' }))
    const form = within(sheet.getByRole('form', { name: "Cid's PIN" }))
    await userEvent.type(form.getByLabelText("Cid's PIN"), '0000')
    await userEvent.click(form.getByRole('button', { name: 'Switch' }))
    if (i < 4) expect(await form.findByText(i === 3 ? 'Wrong PIN. One try left.' : `Wrong PIN. ${4 - i} tries left.`)).toBeInTheDocument()
  }
  expect(await sheet.findByText('Signed out on this device after 5 wrong PINs: sign in again.')).toBeInTheDocument()
  await vi.waitFor(async () => expect(await databases()).not.toContain(databaseName(ids.cid)))
  expect(localStorage.getItem(personalKey(ids.cid, 'units'))).toBeNull()
  expect(await peopleOnDevice()).toEqual(['bea'])
  expect(getAccount()).toMatchObject({ me: { id: ids.bea } })
})

test("Ann's waiting changes: shown next to her while Bea uses the app, never sent as Bea's or while Bea uses it; sent as hers, once, after switching back", async () => {
  const { ids, sent, weighIn, goOffline, goOnline } = await device(['bea', 'ann'])
  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  goOnline()
  await act(() => switchTo(ids.bea))
  await act(() => flush())
  await api.send(writes.weighIn({ date: '2026-11-11' }, 60))
  expect(await weighIn('ann')).toBeNull()
  expect(await weighIn('bea')).toBeNull()
  expect(await weighIn('bea', '2026-11-11')).toBe(60)
  expect(sent.filter((line) => line.startsWith('PUT /api/weights/2026-11-10'))).toEqual([])
  expect(await waitingChangesOf(ids.ann)).toBe(1)
  const sheet = await openSwitcher('Bea')
  expect(await row(sheet, 'Ann').findByText(/1 change waiting/)).toBeInTheDocument()

  await userEvent.click(sheet.getByRole('button', { name: 'Switch to Ann' }))
  await vi.waitFor(async () => expect(await weighIn('ann')).toBe(80))
  await act(() => flush())
  expect(sent.filter((line) => line.startsWith('PUT /api/weights/2026-11-10'))).toEqual([`PUT /api/weights/2026-11-10 ${ids.ann}`])
  expect(await weighIn('bea')).toBeNull()
})

test('the PIN card sets a PIN; Lock (with a PIN only): nobody uses the app, the chooser lists everyone; picking Bea asks hers; signing out leaves the others to pick', async () => {
  const { ids } = await device(['ann', 'bea'])
  let sheet = await openSwitcher('Bea')
  expect(sheet.queryByRole('button', { name: 'Lock' })).not.toBeInTheDocument() // no PIN
  await userEvent.keyboard('{Escape}')
  window.history.replaceState(null, '', '/more/account')
  cleanup()
  render(<Root />)
  const card = within(await screen.findByRole('region', { name: 'PIN for switching' }))
  expect(card.getByText(/can’t switch to you/)).toBeInTheDocument()
  expect(card.getByText(/doesn’t encrypt what this device keeps for you offline/)).toBeInTheDocument()
  await userEvent.type(card.getByLabelText('New PIN'), '2468')
  await userEvent.type(card.getByLabelText('New PIN again'), '2469')
  await userEvent.click(card.getByRole('button', { name: 'Set PIN' }))
  expect(await card.findByText('The two PINs are not the same.')).toBeInTheDocument()
  await userEvent.clear(card.getByLabelText('New PIN again'))
  await userEvent.type(card.getByLabelText('New PIN again'), '2468')
  await userEvent.click(card.getByRole('button', { name: 'Set PIN' }))
  expect(await card.findByRole('status')).toHaveTextContent('PIN saved.')
  expect(getAccount()).toMatchObject({ me: { id: ids.bea, hasPin: true } })
  expect(card.getByRole('button', { name: 'Remove PIN' })).toBeInTheDocument()

  sheet = await openSwitcher('Bea')
  await userEvent.click(sheet.getByRole('button', { name: 'Lock' }))
  const chooser = within(await screen.findByRole('region', { name: "Who's using this?" }))
  expect(window.location.pathname).toBe('/')
  expect(getAccount()).toEqual({ status: 'signedOut' })
  expect((await fetch('/api/me')).status).toBe(401)
  expect(rows(chooser)).toEqual(['AAnnann', 'BBeabea'])
  await userEvent.click(chooser.getByRole('button', { name: 'Switch to Bea' }))
  const form = within(chooser.getByRole('form', { name: "Bea's PIN" }))
  await userEvent.type(form.getByLabelText("Bea's PIN"), '2468')
  await userEvent.click(form.getByRole('button', { name: 'Switch' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ me: { id: ids.bea } }))

  // Bea signs out (as before, with its warning): the chooser, Ann still there; "Sign in someone else" and back.
  sheet = await openSwitcher('Bea')
  await userEvent.click(sheet.getByRole('button', { name: 'Sign out Bea' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
  const after = within(await screen.findByRole('region', { name: "Who's using this?" }))
  expect(rows(after)).toEqual(['AAnnann'])
  await userEvent.click(after.getByRole('button', { name: 'Sign in someone else' }))
  const signInPage = within(await screen.findByRole('region', { name: 'Sign in' }))
  await userEvent.click(signInPage.getByRole('button', { name: "Who's using this?" }))
  await userEvent.click(within(await screen.findByRole('region', { name: "Who's using this?" })).getByRole('button', { name: 'Switch to Ann' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ me: { id: ids.ann } }))
})

test('Add person: the sign-in page, back to the one using the app; a password or a passkey there signs someone in next to the others', async () => {
  const origin = window.location.origin
  const authenticator = fakeAuthenticator(origin)
  vi.spyOn(passkeys, 'supported').mockReturnValue(true)
  vi.spyOn(passkeys, 'create').mockImplementation(async (options) => authenticator.create(options))
  vi.spyOn(passkeys, 'get').mockImplementation(async (options) => authenticator.get(options))
  const { api: server, ids } = await device(['ann'], { PUBLIC_URL: origin })
  // Cid has a passkey (in the authenticator), added through the API.
  const cids = await server.post('/api/auth/login').send({ username: 'cid', password: 'cids password' }).expect(200)
  const cookie = String(cids.headers['set-cookie']).split(';')[0]
  const start = await server.post('/api/auth/passkeys/start').set('Cookie', cookie).set('X-Pumpernickel-Person', ids.cid).send({ intent: 'add' }).expect(200)
  const flow = ([] as string[])
    .concat(start.headers['set-cookie'])
    .find((value) => value.startsWith('pn_passkey='))!
    .split(';')[0]
  await server
    .post('/api/auth/passkeys/finish')
    .set('Cookie', `${cookie}; ${flow}`)
    .set('X-Pumpernickel-Person', ids.cid)
    .send({ response: authenticator.create(start.body.options) })
    .expect(201)

  window.history.replaceState(null, '', '/history')
  let sheet = await openSwitcher('Ann')
  await userEvent.click(sheet.getByRole('button', { name: 'Add person' }))
  let page = within(await screen.findByRole('region', { name: 'Add a person' }))
  expect(page.getByRole('note')).toHaveTextContent('Ann stays signed in on this device. Sign in the person to add.')
  expect(page.getByRole('textbox', { name: 'Username' })).toHaveValue('')
  await userEvent.click(page.getByRole('button', { name: 'Back to Ann' }))
  expect(await screen.findByRole('button', { name: "Who's using this? Now: Ann" })).toBeInTheDocument()
  expect(getAccount()).toEqual({ status: 'signedIn', me: expect.objectContaining({ id: ids.ann }) })

  sheet = await openSwitcher('Ann')
  await userEvent.click(sheet.getByRole('button', { name: 'Add person' }))
  page = within(await screen.findByRole('region', { name: 'Add a person' }))
  await userEvent.type(page.getByRole('textbox', { name: 'Username' }), 'bea')
  await userEvent.type(page.getByLabelText('Password'), 'beas password')
  await userEvent.click(page.getByRole('button', { name: 'Sign in' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.bea } }))
  expect(window.location.pathname).toBe('/')
  expect(await peopleOnDevice()).toEqual(['ann', 'bea'])

  sheet = await openSwitcher('Bea')
  await userEvent.click(sheet.getByRole('button', { name: 'Add person' }))
  page = within(await screen.findByRole('region', { name: 'Add a person' }))
  await userEvent.click(page.getByRole('button', { name: 'Sign in with a passkey' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.cid } }))
  expect(await peopleOnDevice()).toEqual(['ann', 'bea', 'cid'])
})

test('Add person by someone with a PIN locks first: the sign-in page with the people to pick from as its way back; back to Ann asks her PIN', async () => {
  const { ids, setPin } = await device([])
  await setPin('ann', '2468')
  await act(() => signIn('ann', 'anns password'))
  const sheet = await openSwitcher('Ann')
  await userEvent.click(sheet.getByRole('button', { name: 'Add person' }))
  const page = within(await screen.findByRole('region', { name: 'Sign in' }))
  expect(getAccount()).toEqual({ status: 'signedOut', adding: true })
  expect((await fetch('/api/me')).status).toBe(401) // nobody's app open on the device
  expect(page.queryByRole('button', { name: 'Back to Ann' })).not.toBeInTheDocument()
  await userEvent.click(page.getByRole('button', { name: "Who's using this?" }))
  const chooser = within(await screen.findByRole('region', { name: "Who's using this?" }))
  await userEvent.click(chooser.getByRole('button', { name: 'Switch to Ann' }))
  const form = within(chooser.getByRole('form', { name: "Ann's PIN" }))
  await userEvent.type(form.getByLabelText("Ann's PIN"), '2468')
  await userEvent.click(form.getByRole('button', { name: 'Switch' }))
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: ids.ann } }))
})

test('signing out someone else on the device: the warning names their waiting changes; then their data here is gone, the one using the app stays', async () => {
  const { ids, goOffline, goOnline } = await device(['ann', 'bea'])
  await act(() => switchTo(ids.ann))
  goOffline()
  await api.send(writes.weighIn({ date: '2026-11-10' }, 80))
  await api.send(writes.weighIn({ date: '2026-11-11' }, 81))
  goOnline()
  await act(() => switchTo(ids.bea))
  expect(await databases()).toContain(databaseName(ids.ann))

  const sheet = await openSwitcher('Bea')
  await userEvent.click(await sheet.findByRole('button', { name: 'Sign out Ann' }))
  const dialog = within(await screen.findByRole('alertdialog', { name: 'Sign out Ann on this device?' }))
  expect(dialog.getByText("2 changes of Ann's were not sent yet. Signing Ann out now deletes them from this device: they are lost.")).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Keep signed in' }))
  expect(await peopleOnDevice()).toEqual(['ann', 'bea'])
  await userEvent.click(sheet.getByRole('button', { name: 'Sign out Ann' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
  await vi.waitFor(() => expect(rows(sheet)).toEqual(['BBeaUsing it nowbea']))
  expect(await peopleOnDevice()).toEqual(['bea'])
  expect(await databases()).not.toContain(databaseName(ids.ann))
  expect(getAccount()).toMatchObject({ me: { id: ids.bea } })
})

test('switching needs a connection: without one the switcher says so, and nobody changes', async () => {
  const { ids, goOffline, goOnline } = await device(['ann', 'bea'])
  const sheet = await openSwitcher('Bea')
  await sheet.findByRole('button', { name: 'Switch to Ann' })
  goOffline()
  await userEvent.click(sheet.getByRole('button', { name: 'Switch to Ann' }))
  expect(await sheet.findByText('Switching needs a connection.')).toBeInTheDocument()
  expect(getAccount()).toMatchObject({ me: { id: ids.bea } })
  goOnline()
  expect(await peopleOnDevice()).toEqual(['ann', 'bea'])
  expect((await (await fetch('/api/me')).json()).id).toBe(ids.bea)
})

test("the app's other tabs: told by a bare { type: 'changed' } (no id, no data), they ask the server and follow", async () => {
  expect(typeof BroadcastChannel).toBe('function')
  const { ids } = await device(['ann', 'bea'])
  const otherTab = new BroadcastChannel('pumpernickel-account')
  const heard: unknown[] = []
  otherTab.onmessage = (event) => heard.push(event.data)
  try {
    // This tab switches: the other tabs hear that something changed, and nothing else.
    await act(() => switchTo(ids.ann))
    await vi.waitFor(() => expect(heard.length).toBeGreaterThan(0))
    expect(heard.every((message) => JSON.stringify(message) === '{"type":"changed"}')).toBe(true)

    // Another tab switches to Bea (the server's active person: the same device cookie) and says so: this one follows.
    window.history.replaceState(null, '', '/more/settings')
    await fetch('/api/auth/switch', { method: 'POST', body: JSON.stringify({ userId: ids.bea }) })
    otherTab.postMessage({ type: 'changed' })
    await vi.waitFor(() => expect(getAccount()).toMatchObject({ me: { id: ids.bea } }))
    expect(window.location.pathname).toBe('/')
    await queueLoaded()
    expect(databasePerson()).toBe(ids.bea)
    // Another tab locks: this one shows the chooser.
    await fetch('/api/auth/switch', { method: 'POST', body: JSON.stringify({ userId: null }) })
    otherTab.postMessage({ type: 'changed' })
    const chooser = within(await screen.findByRole('region', { name: "Who's using this?" }))
    expect(getAccount()).toMatchObject({ status: 'signedOut' })
    expect(chooser.queryByRole('note')).not.toBeInTheDocument() // locked, not signed out: no "you have been signed out"
    expect(rows(chooser)).toEqual(['AAnnann', 'BBeabea'])
  } finally {
    otherTab.close()
  }
})

test('in German: the switcher, the PIN prompt, the chooser, the PIN card', async () => {
  const { ids, setPin } = await device(['ann', 'bea'])
  await setPin('ann', '4711')
  await api.put('/api/settings', { language: 'de-DE' })
  setLanguage('de-DE')
  const sheet = within(
    await (async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Wer nutzt das gerade? Jetzt: Bea' }))
      return screen.findByRole('dialog', { name: 'Wer nutzt das gerade?' })
    })(),
  )
  expect(sheet.getByRole('button', { name: 'Person hinzufügen' })).toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Bea abmelden' })).toBeInTheDocument()
  await userEvent.click(await sheet.findByRole('button', { name: 'Zu Ann wechseln' }))
  const form = within(sheet.getByRole('form', { name: 'PIN von Ann' }))
  await userEvent.type(form.getByLabelText('PIN von Ann'), '1111')
  await userEvent.click(form.getByRole('button', { name: 'Wechseln' }))
  expect(await form.findByText('Falsche PIN. Noch 4 Versuche.')).toBeInTheDocument()
  await userEvent.click(form.getByRole('button', { name: 'Abbrechen' }))
  await userEvent.keyboard('{Escape}')
  window.history.replaceState(null, '', '/more/account')
  cleanup()
  render(<Root />)
  const card = within(await screen.findByRole('region', { name: 'PIN zum Wechseln' }))
  expect(card.getByRole('button', { name: 'PIN festlegen' })).toBeInTheDocument()
  expect(card.getByText(/Ohne PIN kann jede Person am Gerät mit einem Tipp zu dir wechseln, auch Admins\./)).toBeInTheDocument()
  expect(getAccount()).toMatchObject({ me: { id: ids.bea } })
})

test("an answer of the person before that arrives after a switch: kept for nobody (not among the new person's answers or offline foods); their changes on the way stay theirs", async () => {
  const { ids, weighIn, sent } = await device(['bea', 'ann'])
  await api.post('/api/your-foods', { name: 'Anns Skyr', unit: 'g', nutrients: { kcal: 76 } })
  // Ann's page asks for her foods: the answer (hers: the server still has Ann using the app) arrives after the switch.
  // Two changes of her page wait for the switch to reach the server first.
  const through = globalThis.fetch
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let switched = () => {}
  const serverSwitched = new Promise<void>((resolve) => (switched = resolve))
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/weights/')) await serverSwitched
    const response = await through(url, init)
    if (url === '/api/auth/switch') switched()
    if (url === '/api/your-foods') await held
    return response
  })
  const late = api.get('/api/your-foods')
  const changes = [api.send(writes.weighIn({ date: '2026-11-09' }, 79)), api.send(writes.weighIn({ date: '2026-11-10' }, 80))]
  await act(() => switchTo(ids.bea))
  release()
  await expect(late).rejects.toThrow('Someone else is using the app now.')
  await Promise.all(changes)
  // Nothing of Ann's among Bea's answers of this session or her offline foods.
  expect(await offlineAnswer('/api/your-foods')).toBeUndefined()
  vi.stubGlobal('fetch', noNetwork)
  await expect(api.get('/api/your-foods')).rejects.toThrow()
  vi.stubGlobal('fetch', through)
  // Ann's changes: refused as Ann's (Bea uses the app on the server), waiting in Ann's queue; none in Bea's or her account.
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  expect(await waitingChangesOf(ids.ann)).toBe(2)
  expect(sent.filter((line) => line.startsWith('PUT /api/weights/') && !line.endsWith(ids.ann))).toEqual([])
  expect([await weighIn('bea', '2026-11-09'), await weighIn('bea', '2026-11-10')]).toEqual([null, null])
})

test('a change made in the moment between the queue of the person before put away and the next one shown: refused, kept in neither queue', async () => {
  const { ids } = await device(['bea', 'ann'])
  const bea = { ...activePerson()!, id: ids.bea, username: 'bea', displayName: 'Bea' }
  await unloadQueue() // (as person-data.ts does first at a switch)
  const change = api.send(writes.weighIn({ date: '2026-11-10' }, 80)) // Ann's page, still Ann's
  setActivePerson(bea) // (then, at once, as person-data.ts goes on)
  setDatabasePerson(ids.bea)
  resumeSync()
  const outcome = await change.then(
    () => 'queued',
    (error: Error) => error.message,
  )
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  expect(await waitingChangesOf(ids.bea)).toBe(0) // (without the check: Ann's change in Bea's queue, sent as hers later)
  expect(await waitingChangesOf(ids.ann)).toBe(0)
  expect(outcome).toBe('Someone else is using the app now.')
})

test("a page of Ann's after another tab switched to Bea: adding a passkey adds nothing to Bea (401 person, the page follows to Bea); signing out signs Ann out, not Bea", async () => {
  const origin = window.location.origin
  const authenticator = fakeAuthenticator(origin)
  vi.spyOn(passkeys, 'supported').mockReturnValue(true)
  vi.spyOn(passkeys, 'create').mockImplementation(async (options) => authenticator.create(options))
  const { ids, orm } = await device(['bea', 'ann'], { PUBLIC_URL: origin })
  // Another tab switches to Bea (the server's active person); this one hasn't heard of it yet.
  const otherTab = () => fetch('/api/auth/switch', { method: 'POST', body: JSON.stringify({ userId: ids.bea }) })
  await otherTab()
  await expect(addPasskey()).rejects.toMatchObject({ status: 401, reason: 'person' })
  expect(await orm.em.fork().count(Passkey, {})).toBe(0)
  await vi.waitFor(() => expect(getAccount()).toMatchObject({ me: { id: ids.bea } })) // (it asked who is: Bea)

  // Ann again here, Bea in the other tab; this one signs out (it shows Ann): Ann is signed out, Bea stays.
  await act(() => switchTo(ids.ann))
  await otherTab()
  await act(() => signOut())
  expect(await peopleOnDevice()).toEqual(['bea'])
  expect((await (await fetch('/api/me')).json()).id).toBe(ids.bea)
})
