import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { HistoryPage } from './HistoryPage.tsx'
import { startTestApi } from '../testing/test-api.ts'

async function seed() {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Chest' })
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'Weighted pull-ups', groupIds: [] })
  await api.put('/api/days/2026-10-27/exercises/1').send({ setsDone: 9 })
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 3 })
  await api.put('/api/days/2026-10-30/exercises/2').send({ setsDone: 4 })
  await api.put('/api/days/2026-11-06/exercises/2').send({ setsDone: 2 })
  await api.put('/api/days/2026-11-06/exercises/2/sets/1').send({ reps: 8, weightKg: 17.5 })
  await api.put('/api/days/2026-11-06/exercises/2/sets/2').send({ reps: 6, weightKg: 20 })
  return api
}

test('shows the done sets per muscle group for the last 8 weeks', async () => {
  await seed()
  render(<HistoryPage today="2026-11-06" />)

  const grid = await screen.findByRole('table', { name: 'Sets per muscle group and week' })
  expect(within(grid).getAllByRole('columnheader')).toHaveLength(9) // group names + 8 weeks
  expect(await within(grid).findByRole('cell', { name: 'Chest, week of 2 Nov: 3 sets' })).toHaveTextContent('3')
  expect(within(grid).getByRole('cell', { name: 'Chest, week of 26 Oct: 9 sets, in zone' })).toHaveTextContent('9')
})

test('with secondary groups counted as half, sets show as 1.5 and the legend leaves no gap', async () => {
  const api = await seed()
  await api.post('/api/groups').send({ name: 'Triceps' })
  const { body: exercises } = await api.get('/api/exercises')
  const { body: groups } = await api.get('/api/groups')
  const triceps = groups.at(-1).id
  await api.put('/api/exercises/1').send({ ...exercises[0], groupIds: [...exercises[0].groupIds, triceps], secondaryGroupIds: [triceps] })
  await api.put('/api/settings').send({ secondarySets: 'half' })
  render(<HistoryPage today="2026-11-06" />)

  const grid = await screen.findByRole('table', { name: 'Sets per muscle group and week' })
  expect(await within(grid).findByRole('cell', { name: 'Triceps, week of 2 Nov: 1.5 sets' })).toHaveTextContent('1.5')
  expect(screen.getByText('< 8')).toBeInTheDocument()
  expect(screen.getByText('> 12')).toBeInTheDocument()
})

test('shows the training days of those weeks', async () => {
  await seed()
  render(<HistoryPage today="2026-11-06" />)

  expect(await screen.findByText('4 training days in 8 weeks')).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Fri 6 Nov: 2 sets' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Thu 5 Nov: rest' })).toBeInTheDocument()
})

test("shows how an exercise's sessions developed", async () => {
  await seed()
  render(<HistoryPage today="2026-11-06" />)

  await screen.findByRole('option', { name: 'Weighted pull-ups' })
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Exercise' }), 'Weighted pull-ups')

  expect(await screen.findByRole('img', { name: 'Heaviest set per session (kg)' })).toBeInTheDocument()
  const sessions = screen.getByRole('table', { name: 'Sessions' })
  const rows = within(sessions).getAllByRole('row')
  expect(rows[1]).toHaveTextContent('Fri 6 Nov2 sets8 × 17.5, 6 × 20 kg')
  expect(rows[2]).toHaveTextContent('Fri 30 Oct4 sets')
})

test("charts an exercise with bands by its sessions' strongest bands, shaded over their range", async () => {
  const api = await seed()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'bands', archived: false })
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
  await api.post('/api/bands').send({ name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 })
  await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 12, bands: [1] })
  await api.put('/api/days/2026-11-02/exercises/1/sets/2').send({ reps: 8, bands: [1, 2] })
  render(<HistoryPage today="2026-11-06" />)

  await screen.findByRole('option', { name: 'Push-ups' })
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Exercise' }), 'Push-ups')
  const chart = await screen.findByRole('img', { name: 'Strongest bands per session (kg)' })
  expect(within(chart).getByLabelText('Range of the bands: 18–39 kg, 2 Nov')).toBeInTheDocument() // red + blue: 7 + 11 to 16 + 23
  expect(screen.getByText('Range of the bands')).toBeInTheDocument() // the legend
  const rows = within(screen.getByRole('table', { name: 'Sessions' })).getAllByRole('row')
  expect(rows[1]).toHaveTextContent('Mon 2 Nov3 sets12 × Red, 8 × Red + Blue')
})

test('charts an assisted exercise by the least help of each session, less higher up, without a band as 0', async () => {
  const api = await seed()
  const pushUps = { name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'bands', assisted: true, archived: false }
  await api.put('/api/exercises/1').send(pushUps)
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 })
  await api.post('/api/bands').send({ name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 })
  await api.put('/api/days/2026-10-20/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-10-20/exercises/1/sets/1').send({ reps: 8, weightKg: -20 }) // helped by 20 kg, noted before the bands
  await api.put('/api/days/2026-10-27/exercises/1/sets/1').send({ reps: 8, bands: [1, 2] })
  await api.put('/api/days/2026-10-27/exercises/1/sets/2').send({ reps: 6, bands: [2] })
  await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 6, bands: [1] })
  await api.put('/api/days/2026-11-02/exercises/1/sets/2').send({ reps: 2 })
  render(<HistoryPage today="2026-11-06" />)

  await screen.findByRole('option', { name: 'Push-ups' })
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Exercise' }), 'Push-ups')
  const chart = await screen.findByRole('img', { name: 'Least help from bands per session (kg, less is higher up)' })
  expect(within(chart).getByLabelText('Range of the bands: 20 kg, 20 Oct')).toBeInTheDocument()
  expect(within(chart).getByLabelText('Range of the bands: 11–23 kg, 27 Oct')).toBeInTheDocument() // blue, not red + blue
  expect(within(chart).getByLabelText('Range of the bands: 0 kg, 2 Nov')).toBeInTheDocument()
  const [first, before, now] = [...chart.querySelectorAll('circle')].map((dot) => Number(dot.getAttribute('cy')))
  expect(before).toBeLessThan(first) // (higher up)
  expect(now).toBeLessThan(before)
  const rows = within(screen.getByRole('table', { name: 'Sessions' })).getAllByRole('row')
  expect(rows[1]).toHaveTextContent('Mon 2 Nov3 sets6 × Red, 2 × no band')
})

test('charts an exercise with kg and bands by its kg; the bands of the best set in the tooltip, those of the sets as chips', async () => {
  const api = await seed()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted_bands', archived: false })
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
  await api.put('/api/days/2026-10-28/exercises/1').send({ setsDone: 2 }) // ticked off, nothing noted per set
  await api.put('/api/days/2026-10-28/efforts/0').send({ rpe: 8 })
  await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 5, weightKg: 60, bands: [1] })
  await api.put('/api/days/2026-11-02/exercises/1/sets/2').send({ reps: 4, weightKg: 62.5, bands: [1, 1] })
  await api.put('/api/days/2026-11-02/exercises/1/sets/3').send({ reps: 3, weightKg: 62.5, bands: [1, 1] })
  render(<HistoryPage today="2026-11-06" />)

  await screen.findByRole('option', { name: 'Push-ups' })
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Exercise' }), 'Push-ups')
  const chart = await screen.findByRole('img', { name: 'Heaviest set per session (kg)' })
  await userEvent.hover(chart)
  expect(await screen.findByText('Red + Red', { selector: 'div' })).toBeInTheDocument()
  const rows = within(screen.getByRole('table', { name: 'Sessions' })).getAllByRole('row')
  const [, row] = rows
  expect(row).toHaveTextContent('5 × 60 kgRed4, 3 × 62.5 kgRed + Red')
  const ticked = rows.find((other) => other.textContent.includes('28 Oct'))!
  expect(ticked.lastElementChild!.textContent).toBe('RPE 8')
  expect([...row.querySelectorAll('[data-band-colour]')]).toHaveLength(3)
})

test('a late answer for an exercise no longer chosen does not show under the one chosen', async () => {
  await seed()
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/exercises/1/sessions') await released // Push-ups answer late
    return toApi(url, init)
  })
  render(<HistoryPage today="2026-11-06" />)
  await screen.findByRole('option', { name: 'Weighted pull-ups' })
  const picker = screen.getByRole('combobox', { name: 'Exercise' })
  await userEvent.selectOptions(picker, 'Push-ups')
  await userEvent.selectOptions(picker, 'Weighted pull-ups')
  const firstRow = async () => within(await screen.findByRole('table', { name: 'Sessions' })).getAllByRole('row')[1]
  expect(await firstRow()).toHaveTextContent('Fri 6 Nov2 sets')

  release()
  await new Promise((resolve) => setTimeout(resolve, 200)) // Push-ups' sessions have arrived
  expect(await firstRow()).toHaveTextContent('Fri 6 Nov2 sets')
})

test('keeps archived exercises in the progress picker', async () => {
  const api = await seed()
  await api.put('/api/exercises/2').send({ name: 'Weighted pull-ups', groupIds: [], measure: 'reps', archived: true })
  render(<HistoryPage today="2026-11-06" />)

  expect(await screen.findByRole('option', { name: 'Weighted pull-ups (archived)' })).toBeInTheDocument()
})

test('charts holds in seconds', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Hollow hold', groupIds: [] })
  await api.put('/api/exercises/3').send({ name: 'Hollow hold', groupIds: [], measure: 'seconds', archived: false })
  await api.put('/api/days/2026-11-05/exercises/3').send({ setsDone: 2 })
  await api.put('/api/days/2026-11-05/exercises/3/sets/1').send({ reps: 30, weightKg: null })
  await api.put('/api/days/2026-11-05/exercises/3/sets/2').send({ reps: 25, weightKg: null })
  render(<HistoryPage today="2026-11-06" />)

  await screen.findByRole('option', { name: 'Hollow hold' })
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Exercise' }), 'Hollow hold')

  expect(await screen.findByRole('img', { name: 'Longest hold (s)' })).toBeInTheDocument()
  expect(within(screen.getByRole('table', { name: 'Sessions' })).getAllByRole('row')[1]).toHaveTextContent('30, 25 s')
})

test('charts the weigh-ins with their 7-day average; a weigh-in can be deleted', async () => {
  const api = await seed()
  await api.put('/api/weights/2026-11-02').send({ kg: 81 })
  await api.put('/api/weights/2026-11-05').send({ kg: 80 })
  render(<HistoryPage today="2026-11-06" />)

  expect(await screen.findByRole('img', { name: 'Weight (kg)' })).toBeInTheDocument()
  const table = screen.getByRole('table', { name: 'Weigh-ins' })
  const rows = within(table).getAllByRole('row')
  expect(rows[1]).toHaveTextContent('Thu 5 Nov80.0 kg80.5 kg')
  expect(rows[2]).toHaveTextContent('Mon 2 Nov81.0 kg81.0 kg')

  await userEvent.click(within(table).getByRole('button', { name: 'Delete weigh-in of Mon 2 Nov' }))
  await vi.waitFor(() => expect(within(screen.getByRole('table', { name: 'Weigh-ins' })).getAllByRole('row')).toHaveLength(2))
  expect((await api.get('/api/weights?from=2026-11-01&to=2026-11-06')).body.weighIns).toEqual([{ date: '2026-11-05', kg: 80 }])
})

test('says when there are no weigh-ins yet', async () => {
  await seed()
  render(<HistoryPage today="2026-11-06" />)
  expect(await screen.findByText('No weigh-ins yet. Weigh in on Today.')).toBeInTheDocument()
})
