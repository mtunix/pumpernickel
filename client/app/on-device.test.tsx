// The client in the build without a server (standalone/): nothing only a server has is offered, and it is never offline.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { resetAccount, startAccount } from '../accounts/account.ts'
import { api } from '../common/api.ts'
import { noteDataBefore } from '../common/data-before.ts'
import { watchInstallOffer } from '../common/install.ts'
import { type Backups, setBackups } from '../data/backup.ts'
import { DataPage } from '../data/DataPage.tsx'
import { setTransport } from '../offline/http.ts'
import { pendingWrites, startSync } from '../offline/queue.ts'
import { showDataOf } from '../offline/person-data.ts'
import { getStatus, setStatus } from '../offline/status.ts'
import { writes } from '../offline/writes.ts'
import { AboutPage } from '../settings/AboutPage.tsx'
import { SettingsPage } from '../settings/SettingsPage.tsx'
import { DoneStep } from '../setup/steps/DoneStep.tsx'
import { WelcomePage } from '../setup/WelcomePage.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { holdRequests, settleRequests } from '../testing/test-requests.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { LostChanges } from './LostChanges.tsx'
import { MorePage } from './MorePage.tsx'
import { Root } from './Root.tsx'

vi.mock('../common/standalone.ts', () => ({ standalone: true }))

const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
/** The browser's navigator, saying these instead. */
function withNavigator(says: object) {
  const real = navigator
  vi.stubGlobal('navigator', new Proxy(real, { get: (_, key) => (key in says ? says[key as never] : Reflect.get(real, key, real)) }))
}
const byServerWords = /server|reminder|\bimport|\badmin|\bsign(ed|ing)?\b/i

test('without a connection a change is made at once, and nothing says offline', async () => {
  const server = startTestApi()
  const answer = globalThis.fetch
  onTestFinished(() => setTransport((url, init) => fetch(url, init)))
  setTransport((url, init) => answer(url, init), { inOrder: true, onDevice: true })
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  startSync()
  window.dispatchEvent(new Event('offline'))
  await api.send(writes.dayNote({ date: '2026-12-16' }, 'Heavy'))
  expect(pendingWrites()).toEqual([])
  expect(getStatus()).toMatchObject({ online: true, stale: false })
  expect((await server.get('/api/days/2026-12-16')).body.note).toBe('Heavy')
})

test('More, Data, Settings and About say nothing of servers, imports or reminders', async () => {
  startTestApi()
  const { container, rerender } = render(<MorePage onOpen={() => {}} />)
  expect(container).not.toHaveTextContent(byServerWords)
  rerender(<DataPage />)
  expect(await screen.findByRole('region', { name: 'On this device' })).toBeVisible()
  expect(container).not.toHaveTextContent(byServerWords)
  rerender(<SettingsPage />)
  expect(await screen.findByRole('region', { name: 'Rest timer' })).toBeVisible()
  expect(container).not.toHaveTextContent(byServerWords)
  rerender(<AboutPage />)
  expect(container).not.toHaveTextContent(/server/i)
  expect(screen.getByRole('link', { name: 'Source code' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Open-source software in the app' })).toBeVisible()
})

test('a link of the sign-in pages opens the app', async () => {
  startTestApi()
  window.history.replaceState(null, '', '/login/link?token=x')
  render(<Root />)
  await startAccount()
  expect(await screen.findByRole('navigation', { name: 'Main' })).toBeVisible()
})

test('a change that a closed page left and that could not be made is named, with why, until it is put away', async () => {
  onTestFinished(() => setStatus({ lost: [] }))
  setStatus({
    lost: [
      { method: 'POST', url: '/api/days/2026-12-16/diary', body: JSON.stringify({ meal: 'lunch', quick: { name: 'Soup' } }) },
      { method: 'POST', url: '/api/groups', body: '{"name":"Back"}', why: 'That name is taken.' },
    ],
  })
  render(<LostChanges />)
  const notice = screen.getByRole('alert')
  expect(notice).toHaveTextContent(/Soup.*Back.*make it again\. \(That name is taken\.\)/)
  const ok = screen.getByRole('button', { name: 'OK' })
  // It comes over the page: a tap on its way then is meant for what is below.
  await expect(userEvent.click(ok)).rejects.toThrow(/pointer-events: none/)
  await waitFor(() => userEvent.click(ok), { timeout: 3000 })
  expect(notice).not.toBeInTheDocument()
})

test('when the first question of a start fails, a page says so and offers to try again: never an empty one', async () => {
  resetAccount()
  onTestFinished(() => {
    resetAccount()
    setTransport((url, init) => fetch(url, init))
  })
  setTransport(() => Promise.reject(new Error('The object is in an invalid state.')), { inOrder: true, onDevice: true })
  const said = vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, href: window.location.href, pathname: '/', reload })
  render(<Root />)
  await act(() => startAccount())
  const page = screen.getByRole('region', { name: "Pumpernickel can't start" })
  expect(page).toHaveTextContent('Nothing was deleted')
  expect(said).toHaveBeenCalledWith('The app could not start:', expect.objectContaining({ message: 'The object is in an invalid state.' }))
  await userEvent.click(within(page).getByRole('button', { name: 'Try again' }))
  expect(reload).toHaveBeenCalledOnce()
})

describe('the setup', () => {
  test('where there was data before and now is none, it says so calmly and leads to a backup; at a real first start it does not', async () => {
    const { get } = startTestApi()
    await showDataOf((await get('/api/me')).body)
    const { unmount } = render(<WelcomePage today="2026-12-16" />)
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Your data is no longer here' })).not.toBeInTheDocument()
    unmount()
    noteDataBefore((await get('/api/me')).body.id)
    const needed = holdRequests((request) => request === 'GET /api/setup')
    render(<WelcomePage today="2026-12-16" />)
    await needed.sent(1)
    expect(screen.queryByRole('region', { name: 'Welcome' })).not.toBeInTheDocument() // (it would be pushed down)
    await needed.release()
    expect(await screen.findByRole('region', { name: 'Your data is no longer here' })).toHaveTextContent(/If you didn't delete it yourself.*backup/)
    expect(screen.getByRole('button', { name: 'I have a backup' })).toBeVisible()
  })

  test('asks for no import, and has the step of the food packs', async () => {
    startTestApi()
    const { container } = render(<WelcomePage today="2026-12-16" />)
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible()
    expect(container).not.toHaveTextContent(/OpenNutriTracker|home screen/)
    expect(screen.getByRole('list', { name: 'Step 1 of 6' })).toBeVisible()
  })

  test('a backup is asked for below, and its button stays: Get started would come under the finger', async () => {
    startTestApi()
    render(<WelcomePage today="2026-12-16" />)
    const button = await screen.findByRole('button', { name: 'I have a backup' })
    await userEvent.click(button)
    expect(screen.getByRole('region', { name: 'Restore a backup' })).toBeVisible()
    expect(button).toBeVisible()
    expect(button).toHaveAttribute('aria-expanded', 'true')
  })

  test('in Safari on an iPhone, says first to add the app to the home screen, and why; opened from there it does not', async () => {
    startTestApi()
    withNavigator({ userAgent: iPhone })
    const { unmount } = render(<WelcomePage today="2026-12-16" />)
    const first = await screen.findByRole('region', { name: 'First, add Pumpernickel to your home screen' })
    expect(first).toHaveTextContent(/seven days.*starts empty/)
    unmount()
    withNavigator({ userAgent: iPhone, standalone: true })
    render(<WelcomePage today="2026-12-16" />)
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible()
    expect(screen.queryByRole('region', { name: /home screen/ })).not.toBeInTheDocument()
  })
})

test('the end of the setup says once where the data is, how it goes and how to keep it', async () => {
  startTestApi()
  render(<DoneStep uses={{ training: true, nutrition: true }} onDone={() => {}} />)
  expect(screen.getByRole('region', { name: 'All set' })).toHaveTextContent(
    /stays in this browser on this device.*a backup now and then under More → Data.*private window/,
  )
})

describe('the data on this device', () => {
  const withStorage = (storage: object) => withNavigator({ storage })

  test('the browser is asked to keep it only by a tap, and what it says is shown', async () => {
    startTestApi()
    const persist = vi.fn(async () => true)
    withStorage({ persisted: async () => false, persist })
    render(<DataPage />)
    const button = await screen.findByRole('button', { name: 'Ask the browser to keep it' })
    expect(persist).not.toHaveBeenCalled()
    await userEvent.click(button)
    expect(await screen.findByText(/^The browser keeps your data/)).toBeVisible()
  })

  test('a browser that would rather not is no failure', async () => {
    startTestApi()
    withStorage({ persisted: async () => false, persist: async () => false })
    render(<DataPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ask the browser to keep it' }))
    expect(await screen.findByText(/Your data stays where it is/)).toBeVisible()
  })

  test('says what would lose it; in Safari on an iPhone, the way to the home screen in an order that takes the data along', async () => {
    startTestApi()
    const device = () => screen.findByRole('region', { name: 'On this device' })
    const { unmount } = render(<DataPage />)
    expect(await device()).toHaveTextContent(/clear the browser's data, delete the app or lose the device/)
    expect(await device()).not.toHaveTextContent(/Safari/)
    unmount()
    withNavigator({ userAgent: iPhone, storage: { persisted: async () => false } })
    render(<DataPage />)
    expect(await device()).toHaveTextContent(/Safari deletes .* seven days/)
    const steps = within(await device()).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringMatching(/^Save a backup/),
      expect.stringMatching(/Share button/),
      expect.stringMatching(/Add to Home Screen/),
      expect.stringMatching(/“I have a backup”/),
    ])
    expect(screen.queryByRole('button', { name: 'Ask the browser to keep it' })).not.toBeInTheDocument() // (the steps are what helps)
  })

  test('where the browser offers it, a button installs the app, once', async () => {
    startTestApi()
    watchInstallOffer()
    render(<DataPage />)
    expect(screen.queryByRole('button', { name: 'Install as an app' })).not.toBeInTheDocument()
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => {}) })
    window.dispatchEvent(offer)
    expect(offer.defaultPrevented).toBe(true)
    await userEvent.click(await screen.findByRole('button', { name: 'Install as an app' }))
    expect(offer.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Install as an app' })).not.toBeInTheDocument()
  })
})

test('Today is shown once it is known whether a backup is due: its reminder would push the rest down', async () => {
  startTestApi()
  let answer = (_state: { newDays: number; due: boolean }) => {}
  setBackups({ state: () => new Promise((resolve) => (answer = resolve)) } as unknown as Backups)
  onTestFinished(() => setBackups(undefined))
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  const lunch = await screen.findByRole('region', { name: 'Lunch', hidden: true })
  await act(settleRequests)
  expect(lunch).not.toBeVisible()
  await act(async () => answer({ newDays: 7, due: true }))
  expect(screen.getByRole('region', { name: 'Time for a backup' })).toBeVisible()
  expect(lunch).toBeVisible()
})
