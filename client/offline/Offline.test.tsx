import { act, render, screen, within } from '@testing-library/react'
import { writes } from './writes.ts'
import { api } from '../common/api.ts'
import type { DiaryDay } from '../diary/diary-types.ts'
import type { Energy } from '../energy/nutrition-types.ts'
import { optimisticActivity, optimisticQuick } from './optimistic.ts'
import { userEvent } from '@testing-library/user-event'
import { discard, flush, realId, resetQueue, startSync } from './queue.ts'
import { forgetKept } from '../common/person.ts'
import { getStatus, setStatus } from './status.ts'
import { SyncStatus } from '../app/SyncStatus.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { TrainingPage } from '../training/TrainingPage.tsx'
import { WaistHistory } from '../body/WaistHistory.tsx'

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

beforeEach(async () => {
  await resetQueue()
  forgetKept()
  setStatus({ online: true, stale: false })
})

/** Profile and 80 kg all week: target 2,010 kcal on 10 Nov (see today/TodayOverview.test.tsx). */
async function seed() {
  const server = startTestApi()
  await server.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  for (let day = 3; day <= 9; day++) await server.put(`/api/weights/2026-11-0${day}`).send({ kg: 80 })
  const online = globalThis.fetch
  return { server, goOffline: () => vi.stubGlobal('fetch', noNetwork), goOnline: () => vi.stubGlobal('fetch', online) }
}

function renderToday() {
  render(
    <>
      <SyncStatus />
      <TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />
    </>,
  )
}

const kcalLeft = (kcal: string) => screen.findByText(kcal, { selector: 'p' })

test('offline: a quick add shows at once (kcal left too), waits to sync, and is sent when the connection is back', async () => {
  const { server, goOffline, goOnline } = await seed()
  renderToday()
  expect(await kcalLeft('2,010')).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Breakfast' })).toBeInTheDocument()

  goOffline()
  await userEvent.click(screen.getByRole('button', { name: 'Add to Breakfast' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Add to Breakfast' }))
  await userEvent.click(sheet.getByRole('button', { name: 'Quick add' }))
  const form = within(await screen.findByRole('form', { name: 'Quick add' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Name' }), 'Riegel')
  await userEvent.type(form.getByRole('textbox', { name: 'kcal' }), '250')
  await userEvent.click(form.getByRole('button', { name: 'Add' }))

  const breakfast = within(await screen.findByRole('region', { name: 'Breakfast' }))
  expect(await breakfast.findByText('Riegel')).toBeInTheDocument()
  expect(breakfast.getByLabelText('Waiting to sync')).toBeInTheDocument()
  expect(await kcalLeft('1,760')).toBeInTheDocument()
  expect(screen.getByText('Offline — showing saved data')).toBeInTheDocument()
  expect(screen.getByText('1 change waiting to sync')).toBeInTheDocument()
  expect((await server.get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(0)

  goOnline()
  await act(() => flush())
  expect((await server.get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(250)
  expect(screen.queryByText('1 change waiting to sync')).not.toBeInTheDocument()
  expect(screen.queryByText('Offline — showing saved data')).not.toBeInTheDocument()
  expect(await kcalLeft('1,760')).toBeInTheDocument()
  await vi.waitFor(() => expect(breakfast.queryByLabelText('Waiting to sync')).not.toBeInTheDocument())
})

test('offline: weigh-in and an entry created offline can be changed, then all goes out in order', async () => {
  const { server, goOffline, goOnline } = await seed()
  renderToday()
  expect(await kcalLeft('2,010')).toBeInTheDocument()
  goOffline()

  await userEvent.type(screen.getByRole('textbox', { name: 'Weigh-in (kg)' }), '79.5')
  await userEvent.click(screen.getByRole('button', { name: 'Weigh in' }))
  expect(await screen.findByRole('button', { name: 'Update' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('79.5')

  await userEvent.click(screen.getByRole('button', { name: 'Add to Snacks' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Quick add' }))
  const form = within(await screen.findByRole('form', { name: 'Quick add' }))
  await userEvent.type(form.getByRole('textbox', { name: 'kcal' }), '100')
  await userEvent.click(form.getByRole('button', { name: 'Add' }))
  const snacks = within(await screen.findByRole('region', { name: 'Snacks' }))
  await userEvent.click(await snacks.findByRole('button', { name: /Quick add/ }))
  const edit = within(await screen.findByRole('form', { name: 'Quick add' }))
  await userEvent.clear(edit.getByRole('textbox', { name: 'kcal' }))
  await userEvent.type(edit.getByRole('textbox', { name: 'kcal' }), '150')
  await userEvent.click(edit.getByRole('button', { name: 'Save' }))
  expect(await snacks.findByText('150 kcal', { selector: 'span.text-foreground' })).toBeInTheDocument()
  expect(await screen.findByText('3 changes waiting to sync')).toBeInTheDocument()

  goOnline()
  await act(() => flush())
  expect((await server.get('/api/weight/2026-11-10')).body.weighIn).toBe(79.5)
  expect((await server.get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(150)
})

test('offline search in the add sheet: your foods only, the rest needs a connection', async () => {
  const { server, goOffline } = await seed()
  await server.post('/api/your-foods').send({ name: 'Müsli Schoko', unit: 'g', nutrients: { kcal: 400 } })
  renderToday()
  await userEvent.click(await screen.findByRole('button', { name: 'Add to Breakfast' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Add to Breakfast' }))
  await userEvent.type(sheet.getByRole('searchbox', { name: 'Search foods' }), 'musli') // loads your foods (online)
  expect(await sheet.findByRole('region', { name: 'Yours' })).toHaveTextContent('Müsli Schoko')

  goOffline()
  await userEvent.clear(sheet.getByRole('searchbox', { name: 'Search foods' }))
  await userEvent.type(sheet.getByRole('searchbox', { name: 'Search foods' }), 'muesli')
  expect(await sheet.findByText(/Offline: only your foods are searched/)).toBeInTheDocument()
  expect(sheet.getByRole('region', { name: 'Yours' })).toHaveTextContent('Müsli Schoko')
})

test('offline activity search: says it needs a connection, not that nothing was found', async () => {
  const { goOffline } = await seed()
  renderToday()
  expect(await kcalLeft('2,010')).toBeInTheDocument()
  goOffline()
  await userEvent.click(screen.getByRole('button', { name: 'Add activity' }))
  const found = within(await screen.findByRole('list', { name: 'Activities found' }))
  expect(await found.findByText("No connection, and this wasn't loaded before.")).toBeInTheDocument()
  expect(found.queryByText('Nothing found.')).not.toBeInTheDocument()
})

test('a queued change the server refuses shows its error and can be discarded', async () => {
  const { server, goOffline, goOnline } = await seed()
  renderToday()
  expect(await kcalLeft('2,010')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Add activity' }))
  const found = within(await screen.findByRole('list', { name: 'Activities found' }))
  await vi.waitFor(() => expect(found.getAllByRole('button').length).toBeGreaterThan(0))
  goOffline()
  await userEvent.click(found.getAllByRole('button')[0])
  await userEvent.type(screen.getByRole('textbox', { name: 'Minutes' }), '30')
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('1 change waiting to sync')).toBeInTheDocument()

  await server.delete('/api/weights/2026-11-09').set('X-Pumpernickel', '1') // meanwhile: no weight on that day any more → the server refuses
  for (let day = 3; day <= 8; day++) await server.delete(`/api/weights/2026-11-0${day}`).set('X-Pumpernickel', '1')
  goOnline()
  await act(() => flush())
  const alert = within(await screen.findByRole('alert'))
  expect(alert.getByText(/Not saved: Add activity · 2026-11-10/)).toBeInTheDocument()
  expect(alert.getByText('Enter your weight first: activity kcal depend on it.')).toBeInTheDocument()
  await userEvent.click(alert.getByRole('button', { name: 'Discard change' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByText(/waiting to sync/)).not.toBeInTheDocument()
})

test('training offline: set taps keep their order, count in the week and are sent later', async () => {
  const { server, goOffline, goOnline } = await seed()
  await server.post('/api/groups').send({ name: 'Chest' })
  await server.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1] })
  await server.post('/api/plan').send({ weekday: 2, exerciseId: 1, sets: '3', reps: '10', notes: '', optional: false })
  render(
    <>
      <SyncStatus />
      <TrainingPage today="2026-11-10" />
    </>,
  )
  const card = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  expect(await screen.findByRole('row', { name: 'Chest 0 / 8 +3 planned' })).toBeInTheDocument()
  goOffline()
  await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
  await userEvent.click(card.getByRole('button', { name: 'Log set 2' }))
  await userEvent.click(card.getByRole('button', { name: 'Log set 3' }))
  expect(await screen.findByText('3 changes waiting to sync')).toBeInTheDocument()
  expect(card.getByRole('img', { name: 'Done' })).toBeInTheDocument()
  expect(await screen.findByRole('row', { name: 'Chest 3 / 8' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()

  goOnline()
  await act(() => flush())
  expect((await server.get('/api/days/2026-11-10')).body.entries[0].setsDone).toBe(3)
  expect(card.getByRole('img', { name: 'Done' })).toBeInTheDocument()
})

test('kcal left include waiting entries even when the energy answers before the day was loaded', async () => {
  const { server } = await seed()
  const online = globalThis.fetch
  vi.stubGlobal('fetch', ((url: string, init?: RequestInit) => ((init?.method ?? 'GET') === 'GET' ? online(url, init) : noNetwork(url, init))) as typeof fetch)
  const body = { meal: 'snacks' as const, quick: { name: 'Riegel', nutrients: { kcal: 250 } } }
  await api.send(writes.logFood({ date: '2026-11-12' }, body, optimisticQuick('2026-11-12', body)))
  const target = (await server.get('/api/energy/2026-11-12')).body.target
  const energy = await api.get<Extract<Energy, { ready: true }>>('/api/energy/2026-11-12') // the diary of that date was never loaded
  expect(energy.eaten.kcal).toBe(250)
  expect(energy.left).toBe(target - 250)
})

test('kcal left count what a part of the queue has already logged, with the rest still waiting', async () => {
  const { goOffline, goOnline } = await seed()
  const date = '2026-11-10'
  const quick = (name: string, kcal: number) => {
    const body = { meal: 'snacks' as const, quick: { name, nutrients: { kcal } } }
    return api.send(writes.logFood({ date }, body, optimisticQuick(date, body)))
  }
  await api.get(`/api/days/${date}/diary`) // empty, as this session saw it last
  goOffline()
  await quick('A', 100)
  await api.send(writes.waist({ date }, { cm: 9999, neckCm: null })) // refused: the queue stops here
  await quick('B', 50)
  goOnline()
  await flush()
  expect(getStatus().pending).toBe(2)
  const energy = await api.get<Extract<Energy, { ready: true }>>(`/api/energy/${date}`)
  expect(energy.eaten.kcal).toBe(150)
})

test('with a change waiting, the energy and the diary it counts from are asked for at once: a saved copy may take 6 s each', async () => {
  const { goOffline, goOnline } = await seed()
  const date = '2026-11-10'
  await api.get(`/api/days/${date}/diary`)
  goOffline()
  const body = { meal: 'snacks' as const, quick: { name: 'Riegel', nutrients: { kcal: 250 } } }
  await api.send(writes.logFood({ date }, body, optimisticQuick(date, body)))
  goOnline()
  const online = globalThis.fetch
  const asked: string[] = []
  let answer = () => {}
  const slow = new Promise<void>((resolve) => (answer = resolve))
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => {
    asked.push(url)
    await slow
    return online(url, init)
  }) as typeof fetch)
  const reading = api.get<Extract<Energy, { ready: true }>>(`/api/energy/${date}`)
  await new Promise((resolve) => setTimeout(resolve, 50))
  const together = [...asked]
  answer()
  expect((await reading).eaten.kcal).toBe(250)
  expect(together.sort()).toEqual([`/api/days/${date}/diary`, `/api/energy/${date}`])
  expect(asked).toHaveLength(2)
})

test('kcal left count from the saved copy of the diary too when it is newer than the one last shown', async () => {
  // The service worker answers from its copy after 6 s and still saves the server's answer when it comes; another tab
  // reads the diary as well. So the copy can hold food that was waiting when this session last read the day.
  const { server, goOffline, goOnline } = await seed()
  const date = '2026-11-10'
  await api.get(`/api/days/${date}/diary`) // empty
  await server.post(`/api/days/${date}/diary`).send({ meal: 'snacks', quick: { name: 'A', nutrients: { kcal: 100 } } })
  goOffline()
  const body = { meal: 'snacks' as const, quick: { name: 'B', nutrients: { kcal: 50 } } }
  await api.send(writes.logFood({ date }, body, optimisticQuick(date, body)))
  goOnline()
  const online = globalThis.fetch
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => {
    const response = await online(url, init)
    return new Response(await response.text(), { status: response.status, headers: { 'Content-Type': 'application/json', 'X-Served-From': 'cache' } })
  }) as typeof fetch)
  const energy = await api.get<Extract<Energy, { ready: true }>>(`/api/energy/${date}`)
  expect(energy.eaten.kcal).toBe(150)
})

test('sets, training minutes, activities and a quick add made offline give the energy the server gives once synced, all of it', async () => {
  const { server, goOffline, goOnline } = await seed()
  await server.post('/api/exercises').send({ name: 'Bench press', groupIds: [] }) // resistance training, 3 min per set
  await server.post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
  await server.put('/api/training-activities/2').send({ activityCode: '15537', minutesPerSet: 90 })
  // Walking, 4.8 MET: 3.8 × 80 kg × 7 min = 35.47 kcal and 5 min = 25.33 kcal: rounded one by one, their sum is 1 short.
  const walk = async (minutes: number) => (await server.post('/api/days/2026-11-10/activities').send({ code: '17200', minutes })).body.id as number
  const removed = await walk(60)
  await walk(7)
  await api.get('/api/days/2026-11-10/diary')
  const before = await api.get<Extract<Energy, { ready: true }>>('/api/energy/2026-11-10')

  goOffline()
  await api.send(writes.sets({ date: '2026-11-10', exerciseId: 1 }, 4))
  await api.send(writes.sets({ date: '2026-11-10', exerciseId: 2 }, 1))
  await api.send(writes.trainingMinutes({ date: '2026-11-10', code: '15537' }, 75))
  await api.send(writes.deleteActivity({ id: removed }))
  const walking = { code: '17200', met: before.activities[0].met, heading: '', description: before.activities[0].description, curated: true }
  const added = optimisticActivity(walking, 5, 'Home')
  await api.send(writes.addActivity({ date: '2026-11-10' }, { code: '17200', minutes: 5, note: 'Home' }, added))
  const body = { meal: 'snacks' as const, quick: { name: 'Riegel', nutrients: { kcal: 250, protein: 10.4, salt: 0.33 } } }
  await api.send(writes.logFood({ date: '2026-11-10' }, body, optimisticQuick('2026-11-10', body)))
  const offline = await api.get<Extract<Energy, { ready: true }>>('/api/energy/2026-11-10')
  expect(offline.target).toBeGreaterThan(before.target)

  goOnline()
  await act(() => flush())
  const synced = (await server.get('/api/energy/2026-11-10')).body
  const withRealId = JSON.stringify(offline).replaceAll(String(added.id), String(realId(added.id!)))
  expect(JSON.parse(withRealId)).toEqual(synced)
})

// The phone changes an entry from what the API sent (amount and nutrients to 2 decimals), the server from what it
// stored; these entries are logged so that both are the same, so a difference would be one in the rules.
test('entries changed offline (amount, portions, the portion logged with, a quick add) show what the server gives once synced', async () => {
  const { server, goOffline, goOnline } = await seed()
  const nutrients = { kcal: 383.7, protein: 27.13, carbs: 0.07, sugar: 0.07, fat: 30.41, saturatedFat: 19.73, fibre: null, salt: 1.53 }
  const portions = [
    { name: 'Scheibe', amount: 25 },
    { name: 'Stück', amount: 50 },
  ]
  const food = { name: 'Bergkäse', brand: null, unit: 'g', barcodes: [], favourite: false, nutrients, portions }
  const id = (await server.post('/api/your-foods').send(food)).body.foodId as number
  const log = async (body: object) => (await server.post('/api/days/2026-11-10/diary').send({ meal: 'lunch', foodId: id, ...body })).body.id as number
  const asAmount = await log({ amount: 100 })
  const asSlices = await log({ portionName: 'Scheibe', portionCount: 4 })
  const asPieces = await log({ portionName: 'Stück', portionCount: 2 })
  await server.put(`/api/your-foods/${id}`).send({ portions: [{ name: 'Stück', amount: 50 }] }) // "Scheibe" is gone from the food
  const quick = { meal: 'snacks', quick: { name: 'Riegel', nutrients: { kcal: 213.3, protein: 9.87 } } }
  const quickId = (await server.post('/api/days/2026-11-10/diary').send(quick)).body.id as number
  await api.get('/api/days/2026-11-10/diary')

  goOffline()
  await api.send(writes.changeEntry({ id: asAmount }, { amount: 112.6 }))
  await api.send(writes.changeEntry({ id: asSlices }, { portionName: 'Scheibe', portionCount: 3 })) // the portion it was logged with
  await api.send(writes.changeEntry({ id: asPieces }, { portionName: 'Stück', portionCount: 0.75, meal: 'dinner' }))
  await api.send(writes.changeEntry({ id: quickId }, { name: '  Proteinriegel ', nutrients: { kcal: 199.9 } }))
  await api.send(writes.changeEntry({ id: asAmount }, { portionName: 'Scheibe' })) // refused: the food has no "Scheibe" any more
  const offline = await api.get<DiaryDay>('/api/days/2026-11-10/diary')
  expect(offline.meals[2].entries.map((e) => e.name)).toEqual(['Bergkäse'])

  goOnline()
  await act(() => flush())
  expect(getStatus().failed?.error).toBe('The food has no portion "Scheibe".')
  await act(() => discard(getStatus().failed!.seq))
  expect(offline).toEqual((await server.get('/api/days/2026-11-10/diary')).body) // entries, meal and day totals
})

test('offline: a day never loaded on this phone says so instead of an empty page, and loads on Try again', async () => {
  const { goOffline, goOnline } = await seed()
  goOffline()
  render(<TodayOverview today="2026-12-24" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  expect(await screen.findByText("This day hasn't been loaded on this phone yet")).toBeInTheDocument()
  goOnline()
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('kcal left today')).toBeInTheDocument()
  expect(screen.queryByText(/hasn't been loaded/)).not.toBeInTheDocument()
})

test('saved data because the server asked to wait (429) says so, not "Offline"', async () => {
  setStatus({ online: true, stale: true })
  render(<SyncStatus />)
  expect(screen.getByText('Server busy — showing saved data')).toBeInTheDocument()
  expect(screen.queryByText('Offline — showing saved data')).not.toBeInTheDocument()
  act(() => setStatus({ online: false, stale: true }))
  expect(screen.getByText('Offline — showing saved data')).toBeInTheDocument()
  act(() => setStatus({ online: true, stale: false }))
  expect(screen.queryByText(/showing saved data/)).not.toBeInTheDocument()
})

test('the connection is back with nothing waiting: what was shown from the phone is read again, and the banner goes', async () => {
  const { server, goOffline, goOnline } = await seed()
  await api.get('/api/energy/2026-11-10') // seen before
  goOffline()
  startSync()
  renderToday()
  expect(await screen.findByText('Offline — showing saved data')).toBeInTheDocument()
  await server.put('/api/weights/2026-11-10').send({ kg: 79.3 }) // on another phone meanwhile
  goOnline()
  act(() => void window.dispatchEvent(new Event('online')))
  expect(await kcalLeft('2,009')).toBeInTheDocument()
  await vi.waitFor(() => expect(screen.queryByText(/showing saved data/)).not.toBeInTheDocument())
})

test('a waist measured offline shows its body fat (worked out by the server) on History once it is sent', async () => {
  const { server, goOffline, goOnline } = await seed() // a man of 180 cm
  await server.put('/api/waist/2026-11-02').send({ cm: 90, neckCm: null })
  render(<WaistHistory today="2026-11-10" />)
  expect(await screen.findByRole('img', { name: 'Waist (cm)' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Body fat, Navy method (%)' })).not.toBeInTheDocument() // no neck yet

  goOffline()
  await act(() => api.send(writes.waist({ date: '2026-11-10' }, { cm: 88, neckCm: 39 })))
  goOnline()
  await act(() => flush())
  expect(await screen.findByRole('img', { name: 'Body fat, Navy method (%)' })).toBeInTheDocument()
})

test('a bouldering session noted offline shows as the server has it once synced: the day, its week and the energy', async () => {
  const { server, goOffline, goOnline } = await seed()
  await server.post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
  await server.put('/api/exercises/1').send({ name: 'Bouldering', groupIds: [], measure: 'reps', archived: false, track: 'climbs' })
  await server.put('/api/training-activities/1').send({ activityCode: '15537', minutesPerSet: 90 })
  await server.post('/api/plan').send({ weekday: 2, exerciseId: 1, sets: '1', reps: 'session', notes: '', optional: false, minutes: 165 })
  const colours = ['yellow', 'blue'].map((swatch) => ({ name: swatch, swatch }))
  await server.post('/api/gyms').send({ name: 'Hall', colours }).expect(201)
  const urls = ['/api/days/2026-11-10', '/api/weeks/2026-11-09?from=2026-11-10']
  const energyUrl = '/api/energy/2026-11-10'
  await api.get('/api/days/2026-11-10/diary')
  for (const url of urls) await api.get(url)
  const before = await api.get<Extract<Energy, { ready: true }>>(energyUrl)

  goOffline()
  const at = { date: '2026-11-10', exerciseId: 1 }
  await api.send(writes.climbs(at, { colourId: 2, flashes: 0, sends: 0, tries: 1 }))
  await api.send(writes.climbs(at, { colourId: 1, flashes: 2, sends: 0, tries: 0 }))
  await api.send(writes.climbs(at, { colourId: 2, flashes: 0, sends: 1, tries: 1 }))
  const offline = []
  for (const url of urls) offline.push(await api.get<object>(url))
  const energy = await api.get<Extract<Energy, { ready: true }>>(energyUrl)
  expect(energy.target).toBeGreaterThan(before.target)
  expect(offline[0]).toMatchObject({
    entries: [
      {
        setsDone: 1,
        climbs: [
          { colourId: 1, flashes: 2 },
          { colourId: 2, sends: 1 },
        ],
      },
    ],
  })

  goOnline()
  await act(() => flush())
  for (const [i, url] of urls.entries()) expect(offline[i]).toEqual((await server.get(url)).body)
  expect(energy).toEqual((await server.get(energyUrl)).body)
})
