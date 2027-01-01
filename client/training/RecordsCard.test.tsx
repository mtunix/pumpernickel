import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { RecordsCard } from './RecordsCard.tsx'
import { startTestApi } from '../testing/test-api.ts'
import type { Exercise } from './types.ts'

const pullUps: Exercise = {
  id: 1,
  name: 'Weighted pull-ups',
  groupIds: [],
  measure: 'reps',
  track: 'weighted',
  easier: null,
  archived: false,
  bodyweight: false,
  ownEffort: false,
  timer: null,
  setting: null,
  countsReps: false,
}
const lSit: Exercise = {
  id: 2,
  name: 'L-sit',
  groupIds: [],
  measure: 'seconds',
  track: 'amount',
  easier: null,
  archived: false,
  bodyweight: false,
  ownEffort: false,
  timer: null,
  setting: null,
  countsReps: false,
}

async function seed() {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: pullUps.name, groupIds: [] })
  await api.post('/api/exercises').send({ name: lSit.name, groupIds: [] })
  await api.put('/api/days/2026-11-20/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-11-20/exercises/1/sets/1').send({ reps: 3, weightKg: 27 })
  await api.put('/api/days/2026-11-20/exercises/2').send({ setsDone: 1 })
  await api.put('/api/days/2026-11-20/exercises/2/sets/1').send({ reps: 12, weightKg: null })
  return api
}

test('adds milestones; a max from before the app and a new one become the record with what it gained', async () => {
  const api = await seed()
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  const records = await screen.findByRole('list', { name: 'Personal records' })
  expect(within(records).getByRole('listitem', { name: 'Weighted pull-ups' })).toHaveTextContent('3 × 27 kg')
  expect(within(records).getByRole('listitem', { name: 'L-sit' })).toHaveTextContent('12 s')

  for (const [date, kg] of [
    ['2026-05-28', '36'],
    ['2026-11-24', '45'],
  ]) {
    await userEvent.click(screen.getByRole('button', { name: 'Add milestone' }))
    const form = screen.getByRole('form', { name: 'New milestone' })
    await userEvent.clear(within(form).getByLabelText('Date'))
    await userEvent.type(within(form).getByLabelText('Date'), date)
    await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Exercise' }), 'Weighted pull-ups')
    await userEvent.type(within(form).getByRole('textbox', { name: 'Reps' }), '1')
    await userEvent.type(within(form).getByRole('textbox', { name: 'kg' }), kg)
    await userEvent.type(within(form).getByRole('textbox', { name: 'Note' }), 'Max pull')
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Add milestone' })
  }

  const record = await within(screen.getByRole('list', { name: 'Personal records' })).findByRole('listitem', { name: 'Weighted pull-ups' })
  await vi.waitFor(() => expect(record).toHaveTextContent('1 × 45 kg'))
  expect(record).toHaveTextContent('24 Nov · +9 kg since 28 May')
  const milestones = screen.getByRole('list', { name: 'Milestones' })
  expect(
    within(milestones)
      .getAllByRole('listitem')
      .map((item) => item.getAttribute('aria-label')),
  ).toEqual(['Weighted pull-ups, 24 Nov', 'Weighted pull-ups, 28 May'])
  expect((await api.get('/api/milestones')).body[1]).toMatchObject({ date: '2026-05-28', exerciseId: 1, reps: 1, weightKg: 36, note: 'Max pull' })
})

test('a record with bands shows them, and the bands it went up from', async () => {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Band rows', groupIds: [] })
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
  await api.post('/api/bands').send({ name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 })
  await api.put('/api/days/2026-11-20/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-11-20/exercises/1/sets/1').send({ reps: 12, bands: [1, 1] })
  await api.put('/api/days/2026-11-24/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-11-24/exercises/1/sets/1').send({ reps: 6, bands: [1, 2] }) // fewer reps, stronger bands
  const bandRows: Exercise = { ...pullUps, name: 'Band rows', track: 'bands' }
  render(<RecordsCard exercises={[bandRows]} today="2026-11-24" />)

  const record = await within(await screen.findByRole('list', { name: 'Personal records' })).findByRole('listitem', { name: 'Band rows' })
  await vi.waitFor(() => expect(record).toHaveTextContent('6 × Red + Blue'))
  expect(record).toHaveTextContent('24 Nov · Red + Red → Red + Blue since 20 Nov')
})

test('a record of an assisted exercise is the least help: at last no band', async () => {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Pull-ups', groupIds: [] })
  await api.put('/api/exercises/1').send({ name: 'Pull-ups', groupIds: [], measure: 'reps', track: 'bands', assisted: true, archived: false })
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 })
  for (const [date, set] of [
    ['2026-11-20', { reps: 9, bands: [1] }],
    ['2026-11-24', { reps: 2 }],
  ] as const) {
    await api.put(`/api/days/${date}/exercises/1`).send({ setsDone: 1 })
    await api.put(`/api/days/${date}/exercises/1/sets/1`).send(set)
  }
  render(<RecordsCard exercises={[{ ...pullUps, name: 'Pull-ups', track: 'bands', assisted: true }]} today="2026-11-24" />)

  const record = await within(await screen.findByRole('list', { name: 'Personal records' })).findByRole('listitem', { name: 'Pull-ups' })
  await vi.waitFor(() => expect(record).toHaveTextContent('24 Nov · Red → no band since 20 Nov'))
  expect(record).toHaveTextContent('2 × no band')
})

test('a milestone without an exercise needs a note; milestones can be edited and deleted', async () => {
  const api = await seed()
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add milestone' }))
  const form = screen.getByRole('form', { name: 'New milestone' })
  expect(within(form).getByRole('button', { name: 'Save' })).toBeDisabled()
  await userEvent.type(within(form).getByRole('textbox', { name: 'Note' }), 'First 7A boulder')
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))

  const item = await screen.findByRole('listitem', { name: 'First 7A boulder, 24 Nov' })
  await userEvent.click(within(item).getByRole('button', { name: 'Edit First 7A boulder' }))
  const edit = screen.getByRole('form', { name: 'Edit milestone' })
  await userEvent.clear(within(edit).getByRole('textbox', { name: 'Note' }))
  await userEvent.type(within(edit).getByRole('textbox', { name: 'Note' }), 'First 7B boulder')
  await userEvent.click(within(edit).getByRole('button', { name: 'Save' }))

  const changed = await screen.findByRole('listitem', { name: 'First 7B boulder, 24 Nov' })
  await userEvent.click(within(changed).getByRole('button', { name: 'Delete First 7B boulder' }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await vi.waitFor(async () => expect((await api.get('/api/milestones')).body).toEqual([]))
})

test('the form takes the focus and gives it back; a milestone deleted passes it on', async () => {
  const api = await seed()
  await api.post('/api/milestones').send({ date: '2026-11-20', exerciseId: null, reps: null, weightKg: null, note: 'First 7A boulder' })
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit First 7A boulder' }))
  expect(screen.getByRole('form', { name: 'Edit milestone' })).toHaveFocus()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Edit First 7A boulder' })).toHaveFocus())

  await userEvent.click(screen.getByRole('button', { name: 'Delete First 7A boulder' }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Add milestone' })).toHaveFocus())
})

test('reps that are no number hold nothing up once no exercise is chosen, which hides them', async () => {
  await seed()
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add milestone' }))
  const form = within(screen.getByRole('form', { name: 'New milestone' }))
  await userEvent.selectOptions(form.getByRole('combobox', { name: 'Exercise' }), 'Weighted pull-ups')
  await userEvent.type(form.getByRole('textbox', { name: 'Reps' }), '12x')
  await userEvent.selectOptions(form.getByRole('combobox', { name: 'Exercise' }), '')
  await userEvent.type(form.getByRole('textbox', { name: 'Note' }), 'First 7A boulder')
  expect(form.getByRole('button', { name: 'Save' })).toBeEnabled()
})

test('Save tapped twice adds one milestone', async () => {
  const api = await seed()
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add milestone' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'First 7A boulder')
  await userEvent.dblClick(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('listitem', { name: 'First 7A boulder, 24 Nov' })
  expect((await api.get('/api/milestones')).body).toHaveLength(1)
})

test('bouldering: the hardest flash and the hardest top of each gym, with the date each was first done', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
  const colours = ['Yellow', 'Green', 'Blue'].map((name) => ({ name, swatch: name.toLowerCase() }))
  await api.post('/api/gyms').send({ name: 'Hall', colours }).expect(201)
  await api
    .post('/api/gyms')
    .send({ name: 'Cellar', colours: [{ name: 'Red', swatch: 'red' }] })
    .expect(201)
  const climb = (date: string, colourId: number, flashes: number, sends: number, tries = 0) =>
    api.put(`/api/days/${date}/exercises/3/climbs/${colourId}`).send({ flashes, sends, tries }).expect(204)
  await climb('2026-11-10', 1, 4, 0)
  await climb('2026-11-12', 2, 0, 1)
  await climb('2026-11-17', 1, 2, 0)
  await climb('2026-11-17', 2, 0, 2)
  await climb('2026-11-17', 3, 0, 0, 5)
  await climb('2026-11-19', 4, 0, 0, 1) // only tried in the cellar: no record there yet
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  const list = await screen.findByRole('list', { name: 'Hardest boulders' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(1)
  expect(within(list).getByRole('listitem', { name: 'Hall' })).toHaveTextContent('HallFlashYellow10 NovSentGreen12 Nov')
})

test('a milestone that could not be saved says why, with the icon of an error', async () => {
  await seed()
  render(<RecordsCard exercises={[pullUps, lSit]} today="2026-11-24" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add milestone' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'First 7A boulder')
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent("You're offline. This needs a connection.")
  expect(alert.querySelector('svg')).toBeInTheDocument()
})
