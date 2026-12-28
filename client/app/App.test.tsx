import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { App } from './App.tsx'
import { startTestApi } from '../testing/test-api.ts'

afterEach(() => vi.useRealTimers())

const nav = () => within(screen.getByRole('navigation', { name: 'Main' }))

/** The test API with the first-run setup done, as for an install in use (a new one opens /welcome). */
async function startSetUpApi() {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  return api
}

test("opens on today's date in local time and switches pages with the bottom bar", async () => {
  await startSetUpApi()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 4, 0, 30)) // 00:30 in Berlin, still 3 Nov in UTC
  render(<App />)

  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()
  expect(nav().getByRole('button', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('heading', { name: 'Set up your profile' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'Training' }))
  expect(await screen.findByRole('heading', { name: 'Wed 4 Nov' })).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'No plan yet' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'History' }))
  expect(await screen.findByRole('heading', { name: 'Muscle groups per week' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'More' }))
  await userEvent.click(screen.getByRole('button', { name: /^Plan/ }))
  expect(screen.getByRole('heading', { level: 1, name: 'Plan' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Start from a template' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: /^Exercises/ }))
  expect(await screen.findByRole('heading', { level: 2, name: 'Exercises' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: /^Foods/ }))
  expect(screen.getByRole('heading', { level: 1, name: 'Foods' })).toBeInTheDocument()
  expect(await screen.findByText(/^No foods yet/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: /^Data/ }))
  expect(await screen.findByRole('link', { name: 'Food diary (CSV)' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'Today' }))
  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Breakfast' })).toBeInTheDocument()
})

test('More lists its pages in groups', async () => {
  await startSetUpApi()
  window.history.replaceState(null, '', '/more')
  render(<App />)
  const pages = (group: string) =>
    within(screen.getByRole('region', { name: group }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.font-medium')?.textContent)
  expect(pages('Training')).toEqual(['Plan', 'Skills', 'Exercises'])
  expect(pages('Food & body')).toEqual(['Foods', 'Profile & targets', 'Supplements'])
  expect(pages('App')).toEqual(['Data', 'Settings', 'About'])
})

test('the profile prompt on Today opens the profile, and the training link the Training page', async () => {
  await startSetUpApi()
  render(<App />)

  await userEvent.click(await screen.findByRole('button', { name: 'Set up profile' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Profile & targets' })).toBeInTheDocument()
  expect(nav().getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('textbox', { name: 'Height (cm)' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'Today' }))
  await userEvent.click(await screen.findByRole('button', { name: "Today's training" }))
  expect(nav().getByRole('button', { name: 'Training' })).toHaveAttribute('aria-current', 'page')
})

test('the open page is in the URL: a reload opens it again, and the back button goes back', async () => {
  await startSetUpApi()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 4, 12, 0))
  const first = render(<App />)

  await userEvent.click(nav().getByRole('button', { name: 'More' }))
  await userEvent.click(screen.getByRole('button', { name: /^Profile/ }))
  expect(window.location.pathname).toBe('/more/profile')
  first.unmount()

  render(<App />) // a reload
  expect(screen.getByRole('heading', { level: 1, name: 'Profile & targets' })).toBeInTheDocument()
  expect(nav().getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page')

  // Back in the header goes back to More, the way it came (the phone's back button would not return to the profile).
  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  expect(await screen.findByRole('button', { name: /^Plan/ })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/more')

  await userEvent.click(nav().getByRole('button', { name: 'Training' }))
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(screen.getByRole('heading', { name: 'Tue 3 Nov' })).toBeInTheDocument()
  expect(window.location.pathname + window.location.search).toBe('/training?date=2026-11-03')
})

test('a URL opens its page: the day on Today and Training, the tab of Foods', async () => {
  await startSetUpApi()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 4, 12, 0))

  window.history.replaceState(null, '', '/?date=2026-11-02')
  const today = render(<App />)
  expect(screen.getByRole('heading', { name: 'Monday 2 November' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(window.location.search).toBe('?date=2026-11-03')
  await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Today' }))
  expect(window.location.pathname + window.location.search).toBe('/')
  today.unmount()

  window.history.replaceState(null, '', '/more/foods/combos')
  render(<App />)
  expect(await screen.findByRole('tab', { name: 'Combos' })).toHaveAttribute('aria-selected', 'true')
  await userEvent.click(screen.getByRole('tab', { name: 'Recipes' }))
  expect(window.location.pathname).toBe('/more/foods/recipes')
})

describe('the app stays open over midnight', () => {
  /** Opened on Wednesday 4 November at 22:00, Today loaded. */
  async function openInTheEvening() {
    const api = await startSetUpApi()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 10, 4, 22, 0))
    render(<App />)
    await screen.findByRole('heading', { name: 'Set up your profile' })
    return api
  }

  const shownDay = () => screen.getByRole('heading', { level: 2, name: /Nov/ }).textContent
  const address = () => window.location.pathname + window.location.search

  function visibility(state: 'hidden' | 'visible') {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
  }
  afterEach(() => vi.restoreAllMocks())

  /** In the background from `from` on, in front again at `to`. */
  function away(from: Date, to: Date) {
    vi.setSystemTime(from)
    visibility('hidden')
    vi.setSystemTime(to)
    visibility('visible')
  }

  test('back the next morning it shows the new day', async () => {
    await openInTheEvening()
    away(new Date(2026, 10, 4, 22, 5), new Date(2026, 10, 5, 7, 0))
    expect(shownDay()).toBe('Thursday 5 November')
    expect(await screen.findByRole('button', { name: "Today's training" })).toBeInTheDocument()
    expect(address()).toBe('/')
    await screen.findByRole('heading', { name: 'Set up your profile' })
  })

  test('back a few minutes past midnight it stays on the day, as yesterday; Today leads to the new one', async () => {
    await openInTheEvening()
    away(new Date(2026, 10, 4, 23, 50), new Date(2026, 10, 5, 0, 10))
    expect(shownDay()).toBe('Wednesday 4 November')
    expect(address()).toBe('/?date=2026-11-04')
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Today' }))
    expect(shownDay()).toBe('Thursday 5 November')
    expect(address()).toBe('/')
    await screen.findByRole('heading', { name: 'Set up your profile' })
  })

  test('the day it stayed on is not one that was chosen: back after an hour it shows the new day', async () => {
    await openInTheEvening()
    away(new Date(2026, 10, 4, 23, 50), new Date(2026, 10, 5, 0, 10))
    away(new Date(2026, 10, 5, 0, 15), new Date(2026, 10, 5, 0, 30)) // (still the same evening)
    expect(shownDay()).toBe('Wednesday 4 November')
    away(new Date(2026, 10, 5, 0, 35), new Date(2026, 10, 5, 7, 0))
    expect(shownDay()).toBe('Thursday 5 November')
    expect(address()).toBe('/')
    await screen.findByRole('heading', { name: 'Set up your profile' })
  })

  test('the same day opened again by the person stays, however long the app was away', async () => {
    await openInTheEvening()
    away(new Date(2026, 10, 4, 23, 50), new Date(2026, 10, 5, 0, 10))
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Today' }))
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Previous day' }))
    expect(address()).toBe('/?date=2026-11-04')
    away(new Date(2026, 10, 5, 0, 35), new Date(2026, 10, 5, 7, 0))
    expect(address()).toBe('/?date=2026-11-04')
    await screen.findByRole('heading', { name: 'Set up your profile' })
  })

  test('a weigh-in typed and not saved is still there the next morning, on its day', async () => {
    await openInTheEvening()
    await userEvent.type(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' }), '80.4')
    away(new Date(2026, 10, 4, 22, 5), new Date(2026, 10, 5, 7, 0))
    expect(address()).toBe('/?date=2026-11-04')
    expect(shownDay()).toBe('Wednesday 4 November')
    expect(screen.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('80.4')
  })

  test('in front all the time it goes on with the day, whatever is tapped', async () => {
    await openInTheEvening()
    vi.setSystemTime(new Date(2026, 10, 4, 22, 50))
    fireEvent.pointerDown(document.body)
    vi.setSystemTime(new Date(2026, 10, 4, 23, 45))
    fireEvent.keyDown(document.body, { key: 'Tab' })
    aMinuteIn(new Date(2026, 10, 5, 0, 10))
    expect(shownDay()).toBe('Wednesday 4 November')
    await userEvent.click(nav().getByRole('button', { name: 'Training' }))
    expect(await screen.findByRole('heading', { name: 'Wed 4 Nov' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'No plan yet' })).toBeInTheDocument()
  })

  /** In front at that time, the app looks at the day once. */
  function aMinuteIn(time: Date) {
    vi.setSystemTime(time)
    act(() => void vi.advanceTimersByTime(60_000))
  }

  test('left in front over night it goes to the new day by itself, an hour after the last touch', async () => {
    await openInTheEvening()
    vi.setSystemTime(new Date(2026, 10, 4, 23, 30))
    fireEvent.pointerDown(document.body)
    aMinuteIn(new Date(2026, 10, 5, 0, 20))
    expect(shownDay()).toBe('Wednesday 4 November')
    aMinuteIn(new Date(2026, 10, 5, 0, 30))
    expect(shownDay()).toBe('Thursday 5 November')
    expect(address()).toBe('/')
    await screen.findByRole('heading', { name: 'Set up your profile' })
  })

  test('left in front with something typed, it stays on its day', async () => {
    await openInTheEvening()
    await userEvent.type(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' }), '80.4')
    aMinuteIn(new Date(2026, 10, 5, 7, 0))
    expect(shownDay()).toBe('Wednesday 4 November')
    expect(address()).toBe('/?date=2026-11-04')
    expect(screen.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('80.4')
  })

  test('the first tap after a night asleep only brings the new day; the next one counts', async () => {
    await openInTheEvening()
    vi.setSystemTime(new Date(2026, 10, 5, 7, 0)) // no timer has fired yet
    await userEvent.click(nav().getByRole('button', { name: 'Training' }))
    expect(shownDay()).toBe('Thursday 5 November')
    expect(address()).toBe('/')
    await userEvent.click(nav().getByRole('button', { name: 'Training' }))
    expect(await screen.findByRole('heading', { name: 'Thu 5 Nov' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'No plan yet' })).toBeInTheDocument()
  })

  test('tomorrow opened in the evening is today in the morning: the first tap counts', async () => {
    await openInTheEvening()
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Next day' }))
    expect(address()).toBe('/?date=2026-11-05')
    vi.setSystemTime(new Date(2026, 10, 5, 7, 0))
    await userEvent.click(nav().getByRole('button', { name: 'Training' }))
    expect(await screen.findByRole('heading', { name: 'Thu 5 Nov' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'No plan yet' })).toBeInTheDocument()
  })

  test.each([
    ['a key', () => fireEvent.keyDown(document.body, { key: 'Tab' })],
    ['a scroll', () => [fireEvent.pointerDown(document.body), fireEvent.pointerCancel(document.body)]],
  ])('the first touch was %s: a click without a press after it (a screen reader) counts', async (_, touch) => {
    await openInTheEvening()
    vi.setSystemTime(new Date(2026, 10, 5, 7, 0))
    act(() => void touch())
    expect(shownDay()).toBe('Thursday 5 November')
    fireEvent.click(nav().getByRole('button', { name: 'Training' }))
    expect(await screen.findByRole('heading', { name: 'Thu 5 Nov' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'No plan yet' })).toBeInTheDocument()
  })

  test('on a day the person opened the first tap after a night counts', async () => {
    await openInTheEvening()
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Previous day' }))
    vi.setSystemTime(new Date(2026, 10, 5, 7, 0))
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Previous day' }))
    expect(address()).toBe('/?date=2026-11-02')
    await screen.findByRole('heading', { name: 'Set up your profile' })
  })

  test('a workout goes on past midnight with its rest timer, also after a look at another page', async () => {
    const api = await openInTheEvening()
    await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [] }).expect(201)
    await api.post('/api/plan').send({ weekday: 3, exerciseId: 1, sets: '4', reps: '8', notes: '', optional: false }).expect(201)
    await userEvent.click(nav().getByRole('button', { name: 'Training' }))
    await screen.findByRole('button', { name: /^Log set 1/ })
    away(new Date(2026, 10, 4, 23, 50), new Date(2026, 10, 5, 0, 10))
    await userEvent.click(nav().getByRole('button', { name: 'Today' }))
    await userEvent.click(nav().getByRole('button', { name: 'Training' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Previous day' }))
    expect(address()).toBe('/training?date=2026-11-04')
    await userEvent.click(await screen.findByRole('button', { name: /^Log set 1/ }))
    expect(await screen.findByRole('group', { name: 'Rest timer' })).toBeInTheDocument()
  })
})

describe('first run', () => {
  test('a new install opens the setup once; skipping it opens Today and it does not come back', async () => {
    const api = startTestApi()
    const first = render(<App />)
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/welcome')
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Skip setup' }))
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
    expect((await api.get('/api/setup')).body.needed).toBe(false)
    first.unmount()

    render(<App />) // the next start
    await screen.findByRole('heading', { name: 'Set up your profile' })
    expect(window.location.pathname).toBe('/')
  })

  test('without a connection, or with only a saved answer, the app opens as usual', async () => {
    startTestApi()
    const fetchToApi = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url === '/api/setup') throw new TypeError('Failed to fetch')
      return fetchToApi(url, init)
    })
    const offline = render(<App />)
    await screen.findByRole('heading', { name: 'Set up your profile' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(window.location.pathname).toBe('/')
    offline.unmount()

    // The service worker's saved copy of an earlier answer: not trusted for this.
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url === '/api/setup')
        return new Response(JSON.stringify({ needed: true, uses: null, foods: { databaseMissing: true } }), {
          headers: { 'Content-Type': 'application/json', 'X-Served-From': 'cache' },
        })
      return fetchToApi(url, init)
    })
    render(<App />)
    await screen.findByRole('heading', { name: 'Set up your profile' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(window.location.pathname).toBe('/')
  })
})

test('More → About links the source code and credits the data sources', async () => {
  await startSetUpApi()
  render(<App />)

  await userEvent.click(nav().getByRole('button', { name: 'More' }))
  await userEvent.click(screen.getByRole('button', { name: /^About/ }))
  expect(window.location.pathname).toBe('/more/about')
  expect(screen.getByRole('heading', { level: 1, name: 'About' })).toBeInTheDocument()

  // The AGPL asks a server to offer its users the source: the link comes from package.json.
  expect(await screen.findByRole('link', { name: 'Source code' })).toHaveAttribute('href', 'https://github.com/mtunix/pumpernickel')
  expect(screen.getByRole('link', { name: 'Open-source software in the app' })).toHaveAttribute('href', '/third-party-licenses.txt')
  expect(screen.getByText(/GNU Affero General Public License, version 3 or later/)).toBeInTheDocument()

  expect(screen.getByText(/Max Rubner-Institut \(2025\): Bundeslebensmittelschlüssel/)).toBeInTheDocument()
  expect(screen.getByText(/Contains information from Open Food Facts, which is made available here under the Open Database License/)).toBeInTheDocument()
  expect(screen.getByText(/2024 Adult Compendium of Physical Activities, unchanged/)).toBeInTheDocument()
})
