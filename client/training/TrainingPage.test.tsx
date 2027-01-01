import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { TrainingPage } from './TrainingPage.tsx'
import { showTestPerson, startTestApi } from '../testing/test-api.ts'
import { forgetKept, type Me, setActivePerson } from '../common/person.ts'
import { setUnits } from '../common/units.ts'
import { flush } from '../offline/queue.ts'
import { setRest, setRestTimer } from './rest-state.ts'

/** The Log button of the card on top: "Log set 2", "Log set 2 · 8 × 20 kg". */
const logSet = /^Log set \d+( ·|$)/

/** Brings an exercise from Later today up to the card on top, and gives that card. */
async function bringUp(name: string) {
  const row = await screen.findByRole('listitem', { name })
  await userEvent.click(within(row).getByRole('button', { name: new RegExp(`^${name}`) }))
  return within(screen.getByRole('listitem', { name }))
}

async function seedMondayPlan() {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Chest' })
  await api.post('/api/groups').send({ name: 'Quads' })
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'Bulgarian split squats', groupIds: [2] })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: 'Alternate with split squats', optional: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 2, sets: '5–6', reps: '4–8 per leg', notes: '', optional: true })
  return api
}

test("shows the day's planned exercises with their targets", async () => {
  await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)

  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(screen.getByRole('heading', { name: 'Mon 2 Nov' })).toBeInTheDocument()
  expect(pushUps).toHaveTextContent('4 × 4–8')
  expect(pushUps).toHaveTextContent('Alternate with split squats')
  expect(pushUps).toHaveTextContent('0 / 4 sets')
  expect(screen.getByRole('heading', { name: 'Up next' })).toBeInTheDocument()
  // The optional split squats wait under Later today, in short.
  expect(screen.getByRole('heading', { name: 'Later today' })).toBeInTheDocument()
  const squats = screen.getByRole('listitem', { name: 'Bulgarian split squats' })
  expect(within(squats).getByText('optional')).toBeInTheDocument()
  expect(squats).toHaveTextContent('5–6 × 4–8 per leg')
})

test('Log and Undo count done sets and save them', async () => {
  const api = await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(within(pushUps).queryByRole('button', { name: /^Undo set/ })).not.toBeInTheDocument()

  await userEvent.click(within(pushUps).getByRole('button', { name: 'Log set 1' }))
  await userEvent.click(within(pushUps).getByRole('button', { name: 'Log set 2' }))
  await userEvent.click(within(pushUps).getByRole('button', { name: 'Undo set 2' }))

  expect(pushUps).toHaveTextContent('1 / 4 sets')
  // the page sends the taps one after another
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].setsDone).toBe(1))
})

test('the first set ever with a weight says how to choose it; none without a weight, nor once there is a set to go by', async () => {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Quads' })
  await api.post('/api/exercises').send({ name: 'Back squat', groupIds: [1] })
  await api.put('/api/exercises/1').send({ name: 'Back squat', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '3', reps: '6–10', notes: '', optional: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 2, sets: '3', reps: '6–10', notes: '', optional: false })
  render(<TrainingPage today="2026-11-02" />)
  const advice = /^First time\? Take a weight you could lift about two more times than planned/
  const squat = within(await screen.findByRole('listitem', { name: 'Back squat' }))
  expect(await squat.findByText(advice)).toBeInTheDocument()
  await userEvent.type(squat.getByLabelText('Reps of next set'), '8')
  await userEvent.type(squat.getByLabelText('kg of next set'), '40')
  expect(squat.getByText(advice)).toBeInTheDocument()
  await userEvent.click(squat.getByRole('button', { name: logSet }))
  expect(squat.queryByText(advice)).not.toBeInTheDocument()
  expect((await bringUp('Push-ups')).queryByText(advice)).not.toBeInTheDocument()
})

test('an exercise is done once the lower end of its sets is reached', async () => {
  await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  const squats = await bringUp('Bulgarian split squats')

  for (let set = 1; set <= 4; set++) await userEvent.click(squats.getByRole('button', { name: logSet }))
  expect(squats.queryByRole('img', { name: 'Done' })).not.toBeInTheDocument()

  await userEvent.click(squats.getByRole('button', { name: logSet }))
  expect(squats.getByRole('img', { name: 'Done' })).toBeInTheDocument()
})

test('sets logged for an exercise that is no longer planned show without a target', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 3 })
  await api.delete('/api/plan/1').set('X-Pumpernickel', '1')
  render(<TrainingPage today="2026-11-02" />)

  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(within(pushUps).getByText('3 sets')).toBeInTheDocument()
})

test('can move to other days, e.g. to log a forgotten set', async () => {
  await seedMondayPlan()
  render(<TrainingPage today="2026-11-03" />)
  expect(await screen.findByText('Nothing planned.')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(await screen.findByRole('listitem', { name: 'Push-ups' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Mon 2 Nov' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(await screen.findByText('Nothing planned.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Tue 3 Nov' })).toBeInTheDocument()
})

test("shows the week's done sets per muscle group and updates them", async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-05/exercises/2').send({ setsDone: 3 }) // Thursday, same week
  render(<TrainingPage today="2026-11-02" />)

  expect(await screen.findByRole('heading', { name: 'This week' })).toBeInTheDocument()
  expect(screen.getByText(/2 Nov – 8 Nov · aim for 8–12 sets/)).toBeInTheDocument()
  expect(await screen.findByRole('row', { name: 'Chest 0 / 8 +4 planned' })).toBeInTheDocument()
  expect(screen.getByRole('row', { name: 'Quads 3 / 8' })).toBeInTheDocument()

  const pushUps = screen.getByRole('listitem', { name: 'Push-ups' })
  await userEvent.click(within(pushUps).getByRole('button', { name: logSet }))
  expect(await screen.findByRole('row', { name: 'Chest 1 / 8 +3 planned' })).toBeInTheDocument()
})

test('the week shows the groups furthest behind, all of them on demand', async () => {
  const api = startTestApi()
  for (const name of ['Chest', 'Back', 'Quads', 'Calves', 'Core']) await api.post('/api/groups').send({ name })
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'Rows', groupIds: [2] })
  await api.post('/api/exercises').send({ name: 'Squats', groupIds: [3] })
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 9 }) // Chest in the zone
  await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 2 })
  await api.put('/api/days/2026-11-02/exercises/3').send({ setsDone: 1 })
  render(<TrainingPage today="2026-11-02" />)

  expect(await screen.findByText(/1 of 5 groups at 8\+/)).toBeInTheDocument()
  // The three furthest behind, fewest first
  await vi.waitFor(() => expect(screen.getAllByRole('row').map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['Calves', 'Core', 'Quads']))
  await userEvent.click(screen.getByRole('button', { name: 'All 5 muscle groups' }))
  expect(screen.getByRole('row', { name: 'Chest 9 / 8 In zone' })).toBeInTheDocument()
  expect(screen.getByRole('row', { name: 'Back 2 / 8' })).toBeInTheDocument()
})

test("sums up how many of the day's exercises are done", async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 4 })
  render(<TrainingPage today="2026-11-02" />)

  // The optional split squats only count once they are done.
  expect(await screen.findByRole('progressbar', { name: '1 of 1 done' })).toHaveAttribute('aria-valuenow', '100')
})

test('offers a way back to today when another day is shown', async () => {
  await seedMondayPlan()
  render(<TrainingPage today="2026-11-03" />)
  await screen.findByText('Nothing planned.')
  expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Today' }))

  expect(screen.getByRole('heading', { name: 'Tue 3 Nov' })).toBeInTheDocument()
})

async function openExtras() {
  await userEvent.click(screen.getByRole('button', { name: 'Add an extra' }))
  return screen.findByRole('dialog', { name: 'Add an extra' })
}

const extraNames = (sheet: HTMLElement) =>
  within(
    within(sheet)
      .queryAllByRole('list')
      .find((list) => !list.hasAttribute('aria-labelledby')) ?? document.createElement('ul'), // (not the library's, below yours)
  )
    .queryAllByRole('button')
    .map((button) => button.textContent)

test('offers the extras in alphabetical order', async () => {
  const api = await seedMondayPlan()
  await api.post('/api/exercises').send({ name: 'Ab wheel', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'calf raises', groupIds: [2] })
  render(<TrainingPage today="2026-11-02" />)
  await screen.findByRole('listitem', { name: 'Push-ups' })

  const sheet = await openExtras()
  expect(extraNames(sheet)).toEqual(['Ab wheel', 'calf raises', 'Dips'])
  // the search field has focus, ready to type
  await waitFor(() => expect(within(sheet).getByRole('searchbox', { name: 'Find an exercise' })).toHaveFocus())

  // the filter narrows the list, case and spaces aside
  await userEvent.type(within(sheet).getByRole('searchbox', { name: 'Find an exercise' }), ' CALF')
  expect(extraNames(sheet)).toEqual(['calf raises'])
  await userEvent.type(within(sheet).getByRole('searchbox', { name: 'Find an exercise' }), 'x')
  expect(within(sheet).getByText('No exercise matches “ CALFx”.')).toBeInTheDocument()
})

describe('an extra that is not in your exercises', () => {
  const find = (sheet: HTMLElement) => within(sheet).getByRole('searchbox', { name: 'Find an exercise' })
  const others = (sheet: HTMLElement) => within(sheet).getByRole('list', { name: 'Not in your exercises' })
  const names = (sheet: HTMLElement) =>
    within(others(sheet))
      .getAllByRole('listitem')
      .map((item) => within(item).getAllByRole('button')[0].getAttribute('aria-label'))

  test('a search shows a few of the library below yours, and more on a tap', async () => {
    await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('listitem', { name: 'Push-ups' })
    const sheet = await openExtras()
    expect(within(sheet).queryByRole('list', { name: 'Not in your exercises' })).not.toBeInTheDocument() // only once searched

    await userEvent.type(find(sheet), 'curl')
    expect(names(sheet)).toHaveLength(5)
    await userEvent.click(within(sheet).getByRole('button', { name: /^Show \d+ more$/ }))
    expect(names(sheet).length).toBeGreaterThan(5)
    expect(names(sheet)).toContain('Add Sliding leg curl')
    expect(within(sheet).queryByRole('button', { name: /^Show \d+ more$/ })).not.toBeInTheDocument()

    await userEvent.clear(find(sheet))
    await userEvent.type(find(sheet), 'dip') // yours looks like the library's Dip: it isn't offered twice
    expect(within(sheet).getByRole('button', { name: 'Dips' })).toBeInTheDocument()
    expect(names(sheet)).not.toContain('Add Dip')
  })

  test('one tap adds it to your exercises and to the day', async () => {
    const api = await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('listitem', { name: 'Push-ups' })
    const sheet = await openExtras()
    await userEvent.type(find(sheet), 'towel leg curl')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add Sliding leg curl' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add an extra' })).not.toBeInTheDocument())

    const curl = await screen.findByRole('listitem', { name: 'Sliding leg curl' })
    expect(within(curl).getByText('extra')).toBeInTheDocument()
    expect((await api.get('/api/exercises')).body.at(-1)).toMatchObject({ name: 'Sliding leg curl', libraryId: 'sliding-leg-curl' })
    expect((await api.get('/api/plan')).body).toHaveLength(2)
  })

  test('one you archived is restored and added; yours is found by the library’s other names too', async () => {
    const api = await seedMondayPlan()
    await api.post('/api/setup/starter').send({ exercises: ['sliding-leg-curl', 'plank'] })
    const plank = (await api.get('/api/exercises')).body.find((e: { name: string }) => e.name === 'Plank')
    await api.put(`/api/exercises/${plank.id}`).send({ ...plank, archived: true })
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('listitem', { name: 'Push-ups' })
    const sheet = await openExtras()
    await userEvent.type(find(sheet), 'towel')
    expect(within(sheet).getByRole('button', { name: 'Sliding leg curl' })).toBeInTheDocument()

    await userEvent.clear(find(sheet))
    await userEvent.type(find(sheet), 'plank')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Restore Plank' }))
    expect(await screen.findByRole('listitem', { name: 'Plank' })).toBeInTheDocument()
    expect((await api.get('/api/exercises')).body.find((e: { name: string }) => e.name === 'Plank').archived).toBe(false)
  })

  test('added in its info, the only match becomes one of yours, and the info stays open', async () => {
    await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('listitem', { name: 'Push-ups' })
    const sheet = await openExtras()
    await userEvent.type(find(sheet), 'superman')
    expect(names(sheet)).toEqual(['Add Superman'])
    await userEvent.click(within(sheet).getByRole('button', { name: 'About Superman' }))
    const info = await screen.findByRole('dialog', { name: 'Superman' })
    await userEvent.click(within(info).getByRole('button', { name: 'Add to your exercises' }))

    expect(await within(sheet).findByRole('button', { name: 'Superman', hidden: true })).toBeInTheDocument() // one of yours now
    expect(within(sheet).queryByRole('list', { name: 'Not in your exercises', hidden: true })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Superman' })).toBeInTheDocument()
  })

  test('one the server refuses keeps the sheet open and says why', async () => {
    await seedMondayPlan()
    const api = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response(JSON.stringify({ error: 'No POST' }), { status: 500 }) : api(url, init),
    )
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('listitem', { name: 'Push-ups' })
    const sheet = await openExtras()
    await userEvent.type(find(sheet), 'plank')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add Plank' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('No POST')
    expect(within(sheet).getByRole('button', { name: 'Add Plank' })).toBeEnabled()
  })
})

test('adds an extra exercise to just this day, without changing the plan', async () => {
  const api = await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  await screen.findByRole('listitem', { name: 'Push-ups' })

  const sheet = await openExtras()
  // Exercises already on the day are not offered again.
  expect(extraNames(sheet)).toEqual(['Dips'])
  await userEvent.click(within(sheet).getByRole('button', { name: 'Dips' })) // one tap adds it and closes
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add an extra' })).not.toBeInTheDocument())

  // It comes up on top, ahead of the planned push-ups: added to be logged now.
  const dips = await screen.findByRole('listitem', { name: 'Dips' })
  expect(within(screen.getAllByRole('list')[0]).getByRole('listitem', { name: 'Dips' })).toBeInTheDocument() // Up next
  expect(screen.getByRole('heading', { name: 'Up next' })).toBeInTheDocument()
  expect(within(dips).getByText('extra')).toBeInTheDocument()
  await userEvent.click(within(dips).getByRole('button', { name: logSet }))
  expect(await screen.findByRole('row', { name: 'Chest 1 / 8 +4 planned' })).toBeInTheDocument()
  expect(within(screen.getByRole('listitem', { name: 'Dips' })).getByText('1 set')).toBeInTheDocument() // done now

  expect((await api.get('/api/plan')).body).toHaveLength(2)
  const nextMonday = await api.get('/api/days/2026-11-09')
  expect(nextMonday.body.entries.map((entry: { name: string }) => entry.name)).not.toContain('Dips')
})

test('an extra added here keeps the sets logged of it on another device meanwhile', async () => {
  const api = await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  await screen.findByRole('listitem', { name: 'Push-ups' })
  const sheet = await openExtras()
  await api.put('/api/days/2026-11-02/exercises/3').send({ setsDone: 2 }).expect(204)
  await userEvent.click(within(sheet).getByRole('button', { name: 'Dips' }))
  expect(await screen.findByRole('listitem', { name: 'Dips' })).toHaveTextContent('2 sets')
  const { entries } = (await api.get('/api/days/2026-11-02')).body as { entries: { name: string; setsDone: number }[] }
  expect(entries.find((entry) => entry.name === 'Dips')).toMatchObject({ setsDone: 2 })
})

test('removes an extra exercise from the day', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/3').send({ setsDone: 0 })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(within(pushUps).queryByRole('button', { name: 'Remove extra' })).not.toBeInTheDocument()

  const dips = await bringUp('Dips')
  await userEvent.click(dips.getByRole('button', { name: 'Remove extra' }))

  await vi.waitFor(() => expect(screen.queryByRole('listitem', { name: 'Dips' })).not.toBeInTheDocument())
  const saved = await api.get('/api/days/2026-11-02')
  expect(saved.body.entries.map((entry: { name: string }) => entry.name)).toEqual(['Push-ups', 'Bulgarian split squats'])
})

test('says "set" for one and "sets" for more', async () => {
  const api = await seedMondayPlan()
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '1', reps: '', notes: '', optional: false })
  await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 1 })
  render(<TrainingPage today="2026-11-02" />)

  expect(within(await screen.findByRole('listitem', { name: 'Bulgarian split squats' })).getByText('1 / 5–6 sets')).toBeInTheDocument()
  const dips = await bringUp('Dips')
  expect(dips.getByText('0 / 1 set')).toBeInTheDocument()
})

test('says so when a set could not be saved and shows what is saved', async () => {
  await seedMondayPlan()
  const fetchToApi = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => (init?.method === 'PUT' ? new Response('', { status: 500 }) : fetchToApi(url, init)))
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })

  await userEvent.click(within(pushUps).getByRole('button', { name: logSet }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save')
  await vi.waitFor(() => expect(screen.getByRole('listitem', { name: 'Push-ups' })).toHaveTextContent('0 / 4 sets'))
})

test('marks muscle groups within 8 to 12 sets a week as in the zone', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 8 }) // Chest
  await api.put('/api/days/2026-11-03/exercises/2').send({ setsDone: 13 }) // Quads
  render(<TrainingPage today="2026-11-02" />)

  expect(await screen.findByText(/2 of 2 groups at 8\+/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'All 2 muscle groups' }))
  expect(await screen.findByRole('row', { name: 'Chest 8 / 8 In zone' })).toBeInTheDocument()
  expect(screen.getByRole('row', { name: 'Quads 13 / 8 Above 12' })).toBeInTheDocument()
})

test('keeps a note for the day', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-03/note').send({ note: 'Rest' })
  render(<TrainingPage today="2026-11-02" />)
  const note = await screen.findByRole('textbox', { name: 'Note for the day' })

  await userEvent.type(note, 'Skin is sore')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.note).toBe('Skin is sore'))

  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(await screen.findByDisplayValue('Rest')).toBeInTheDocument()
})

test('a note is kept when Training is left with the field still open (the back button)', async () => {
  const api = await seedMondayPlan()
  const { unmount } = render(<TrainingPage today="2026-11-02" />)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Note for the day' }), 'Slept badly')
  unmount()
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.note).toBe('Slept badly'))
})

test('notes reps and weight per done set under Details, kept when Details is closed and opened again', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 2 })
  await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 8, weightKg: null })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  expect(pushUps.queryByRole('textbox')).not.toBeInTheDocument()

  await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
  expect(pushUps.getByRole('textbox', { name: 'Reps of set 1' })).toHaveValue('8')
  expect(pushUps.queryByRole('textbox', { name: 'Reps of next set' })).not.toBeInTheDocument() // not tracked: no next set
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of set 2' }), '6')
  await userEvent.type(pushUps.getByRole('textbox', { name: 'kg of set 2' }), '10,5')
  await userEvent.tab()

  await vi.waitFor(async () => {
    const saved = await api.get('/api/days/2026-11-02')
    expect(saved.body.entries[0].details).toEqual([
      { setNumber: 1, reps: 8, weightKg: null, easierReps: null, timedReps: null, bands: null },
      { setNumber: 2, reps: 6, weightKg: 10.5, easierReps: null, timedReps: null, bands: null },
    ])
  })
  await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
  await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
  expect(pushUps.getByRole('textbox', { name: 'kg of set 2' })).toHaveValue('10.5')
})

test('a refused set says so, though its reps, sent with it, are taken; the next change takes the message away', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', archived: false })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.type(await pushUps.findByRole('textbox', { name: 'Reps of next set' }), '6')
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    init?.method === 'PUT' && url.endsWith('/exercises/1') ? Promise.resolve(Response.json({ error: 'No.' }, { status: 500 })) : toApi(url, init),
  )
  await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 6 reps' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Showing what is saved.')
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(screen.getByRole('alert')).toBeInTheDocument()

  vi.stubGlobal('fetch', toApi)
  await userEvent.click(pushUps.getByRole('button', { name: /^Log set 1/ }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('what could not be saved on one day is not said on the next', async () => {
  await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Note for the day' }), 'Tired')
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    init?.method === 'PUT' ? Promise.resolve(Response.json({ error: 'No.' }, { status: 500 })) : toApi(url, init),
  )
  await userEvent.tab()
  await screen.findByRole('alert')

  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(await screen.findByRole('heading', { name: 'Tue 3 Nov' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('reps are saved while typing, without leaving the field', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of set 1' }), '12')

  await vi.waitFor(async () =>
    expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
      { setNumber: 1, reps: 12, weightKg: null, easierReps: null, timedReps: null, bands: null },
    ]),
  )
  expect(pushUps.getByRole('textbox', { name: 'Reps of set 1' })).toHaveFocus()
})

test('reps typed are sent at once when the app is closed or goes to the background, and never as the next person’s', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
  const toApi = globalThis.fetch
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT' && url.endsWith('/sets/1')) sent.push(JSON.parse(String(init.body)).reps)
    return toApi(url, init)
  })
  const { unmount } = render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
  const reps = pushUps.getByRole('textbox', { name: 'Reps of set 1' })
  const soon = () => act(() => new Promise((resolve) => setTimeout(resolve, 50))) // (0.8 s after the last key it is sent anyway)

  fireEvent.change(reps, { target: { value: '11' } })
  window.dispatchEvent(new Event('pagehide'))
  await soon()
  expect(sent).toEqual([11])

  fireEvent.change(reps, { target: { value: '12' } })
  const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  state.mockRestore()
  await soon()
  expect(sent).toEqual([11, 12])

  fireEvent.change(reps, { target: { value: '13' } })
  setActivePerson({ id: 'ben', username: 'ben' } as Me)
  unmount()
  await soon()
  expect(sent).toEqual([11, 12])
})

test('marks what is no number and keeps the last number that was typed', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of set 1' }), '8x')
  await userEvent.tab()

  expect(pushUps.getByRole('textbox', { name: 'Reps of set 1' })).toHaveAttribute('aria-invalid', 'true')
  await vi.waitFor(async () =>
    expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
      { setNumber: 1, reps: 8, weightKg: null, easierReps: null, timedReps: null, bands: null },
    ]),
  )
})

describe('an exercise with an easier variation (pistols, then box pistols)', () => {
  async function seedPistols() {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', easier: 'Knee push-ups', archived: false })
    // Last Monday: 4 + 4, 4 + 3
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 4, easierReps: 4 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/2').send({ reps: 4, easierReps: 3 })
    return api
  }

  test('each set notes both, suggested from last time; a set counts once', async () => {
    const api = await seedPistols()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByText('4 + 4, 4 + 3 reps')).toBeInTheDocument()
    expect(pushUps.getByText('Each set: Push-ups + Knee push-ups')).toBeInTheDocument()

    expect(pushUps.getByRole('textbox', { name: 'Reps of next set' })).toHaveValue('4')
    expect(pushUps.getByRole('textbox', { name: 'Knee push-ups reps of next set' })).toHaveValue('4')
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'Reps of next set' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of next set' }), '5')
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'Knee push-ups reps of next set' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Knee push-ups reps of next set' }), '2')
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 5 + 2 reps' }))
    expect(pushUps.getByText('1 / 4 sets')).toBeInTheDocument()
    await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
    expect(pushUps.getByRole('textbox', { name: 'Knee push-ups reps of set 1' })).toHaveValue('2')
    expect(pushUps.getByText('New best')).toBeInTheDocument() // 5 beats 4, whatever the knee push-ups

    // A done set's easier reps can be corrected, saved while typing.
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'Knee push-ups reps of set 1' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Knee push-ups reps of set 1' }), '3')
    await vi.waitFor(async () => {
      const entry = (await api.get('/api/days/2026-11-02')).body.entries[0]
      expect(entry.setsDone).toBe(1)
      expect(entry.details).toEqual([{ setNumber: 1, reps: 5, weightKg: null, easierReps: 3, timedReps: null, bands: null }])
    })
    const week = (await api.get('/api/weeks/2026-11-02')).body
    expect(week.groups.find((g: { name: string }) => g.name === 'Chest').setsDone).toBe(1)
  })
})

describe('a held exercise that counts reps in the time (side plank hip dips)', () => {
  test('each set notes seconds and reps, suggested from last time, and shows them as "12 in 45 s"', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'seconds', track: 'amount', countsReps: true, archived: false })
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 45, timedReps: 12 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/2').send({ reps: 40, timedReps: 10 })

    render(<TrainingPage today="2026-11-02" />)
    const card = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await card.findByText('12 in 45 s, 10 in 40 s')).toBeInTheDocument()
    expect(card.getByText('Each set: seconds held, reps in that time')).toBeInTheDocument()
    expect(card.getByRole('textbox', { name: 'Seconds of next set' })).toHaveValue('45')
    expect(card.getByRole('textbox', { name: 'Reps in the time of next set' })).toHaveValue('12')

    await userEvent.clear(card.getByRole('textbox', { name: 'Reps in the time of next set' }))
    await userEvent.type(card.getByRole('textbox', { name: 'Reps in the time of next set' }), '13')
    await userEvent.click(card.getByRole('button', { name: 'Log set 1 · 13 reps in 45 s' }))
    await userEvent.click(card.getByRole('button', { name: 'Details' }))
    expect(card.getByRole('textbox', { name: 'Reps in the time of set 1' })).toHaveValue('13')
    expect(card.getByText('New best')).toBeInTheDocument() // 13 dips beat 12, same seconds

    // A done set's reps can be corrected, saved while typing.
    await userEvent.clear(card.getByRole('textbox', { name: 'Reps in the time of set 1' }))
    await userEvent.type(card.getByRole('textbox', { name: 'Reps in the time of set 1' }), '11')
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
        { setNumber: 1, reps: 45, weightKg: null, easierReps: null, timedReps: 11, bands: null },
      ]),
    )
  })
})

describe('an exercise that tracks reps and kg', () => {
  async function seedPullUps() {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
    // Last Monday: 8 × 20, 6 × 22.5
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 8, weightKg: 20 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/2').send({ reps: 6, weightKg: 22.5 })
    return api
  }

  test('shows last time and suggests the next set from it; Log logs the set as it stands', async () => {
    const api = await seedPullUps()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByText('8 × 20, 6 × 22.5 kg')).toBeInTheDocument()
    expect(pushUps.getByText(/Last time, Mon 26 Oct/)).toBeInTheDocument()
    expect(pushUps.getAllByText(/^was/).map((tile) => tile.textContent)).toEqual(['was 8 × 20', 'was 6 × 22.5'])

    expect(pushUps.getByRole('textbox', { name: 'Reps of next set' })).toHaveValue('8')
    expect(pushUps.getByRole('textbox', { name: 'kg of next set' })).toHaveValue('20')
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 8 × 20 kg' }))
    await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
    expect(pushUps.getByRole('textbox', { name: 'Reps of set 1' })).toHaveValue('8')

    // The next set is like the one before it now.
    expect(pushUps.getByRole('textbox', { name: 'kg of next set' })).toHaveValue('20')
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'Reps of next set' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of next set' }), '7')
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'kg of next set' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'kg of next set' }), '22,5')
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 2 · 7 × 22.5 kg' }))
    expect(pushUps.getByText('2 / 4 sets')).toBeInTheDocument()
    expect(pushUps.getByRole('textbox', { name: 'kg of set 2' })).toHaveValue('22.5')
    expect(pushUps.getByRole('textbox', { name: 'Reps of next set' })).toHaveValue('7') // like set 2 again

    await vi.waitFor(async () => {
      const entry = (await api.get('/api/days/2026-11-02')).body.entries[0]
      expect(entry.setsDone).toBe(2)
      expect(entry.details).toEqual([
        { setNumber: 1, reps: 8, weightKg: 20, easierReps: null, timedReps: null, bands: null },
        { setNumber: 2, reps: 7, weightKg: 22.5, easierReps: null, timedReps: null, bands: null },
      ])
    })
  })

  test('a set is not logged while a field holds no number: the field is marked, Log waits until it is one or empty', async () => {
    const api = await seedPullUps()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const kg = await pushUps.findByRole('textbox', { name: 'kg of next set' })
    await pushUps.findByRole('button', { name: 'Log set 1 · 8 × 20 kg' })
    await userEvent.type(kg, ',')
    expect(kg).toHaveAttribute('aria-invalid', 'true')
    const log = pushUps.getByRole('button', { name: 'Log set 1' })
    expect(log).toBeDisabled()

    await userEvent.type(kg, '5')
    expect(pushUps.getByRole('button', { name: 'Log set 1 · 8 × 20.5 kg' })).toBeEnabled()
    await userEvent.clear(kg) // empty: noted without kg, on purpose
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 8 reps' }))
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
        { setNumber: 1, reps: 8, weightKg: null, easierReps: null, timedReps: null, bands: null },
      ]),
    )
  })

  test('a done set can be corrected, and − takes the last one back with its reps', async () => {
    const api = await seedPullUps()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    await pushUps.findByText(/Last time/)
    await userEvent.click(pushUps.getByRole('button', { name: logSet }))
    await userEvent.click(pushUps.getByRole('button', { name: logSet }))
    await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'Reps of set 1' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of set 1' }), '9')
    await userEvent.click(pushUps.getByRole('button', { name: 'Undo set 2' }))

    expect(pushUps.queryByRole('textbox', { name: 'Reps of set 2' })).not.toBeInTheDocument()
    await vi.waitFor(async () => {
      const entry = (await api.get('/api/days/2026-11-02')).body.entries[0]
      expect(entry.setsDone).toBe(1)
      expect(entry.details).toEqual([{ setNumber: 1, reps: 9, weightKg: 20, easierReps: null, timedReps: null, bands: null }])
    })
    // Back on the day later, set 2 comes back empty-handed: from set 1, not from what it was.
    await userEvent.click(pushUps.getByRole('button', { name: logSet }))
    expect(pushUps.getByRole('textbox', { name: 'Reps of set 2' })).toHaveValue('9')
  })

  test('logging the last set keeps it on top with the next one offered; later it is a line under Done that opens', async () => {
    const api = await seedPullUps()
    await api.put('/api/plan/1').send({ weekday: 1, exerciseId: 1, sets: '2', reps: '4–8', notes: '', optional: false })
    await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    await userEvent.click(await pushUps.findByRole('button', { name: 'Log set 2 · 6 × 22.5 kg' }))
    expect(pushUps.getByText('2 / 2 sets')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Just done' })).toBeInTheDocument()
    expect(pushUps.getByRole('button', { name: 'Undo set 2' })).toBeInTheDocument() // still there to correct
    await userEvent.click(pushUps.getByRole('button', { name: 'Next: Bulgarian split squats' }))
    expect(screen.getByRole('heading', { name: 'Up next' })).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Bulgarian split squats' })).getByRole('button', { name: logSet })).toBeInTheDocument()
    cleanup()

    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('heading', { name: 'Done · 1' })
    const row = within(screen.getByRole('listitem', { name: 'Push-ups' }))
    expect(row.getByText('6 × 22.5 kg')).toBeInTheDocument()
    expect(row.queryByRole('textbox')).not.toBeInTheDocument()
    await userEvent.click(row.getByRole('button', { name: /^Push-ups/ }))
    const opened = within(screen.getByRole('listitem', { name: 'Push-ups' }))
    await userEvent.click(opened.getByRole('button', { name: 'Details' }))
    expect(opened.getByRole('textbox', { name: 'Reps of set 2' })).toBeInTheDocument()
    expect(opened.getByRole('textbox', { name: 'Reps of next set' })).toBeInTheDocument()
    await userEvent.click(opened.getByRole('button', { name: 'Fold' }))
    expect(within(screen.getByRole('listitem', { name: 'Push-ups' })).queryByRole('textbox')).not.toBeInTheDocument()

    // Opened again and a set taken back, it is not done any more: it comes up on top.
    await userEvent.click(within(screen.getByRole('listitem', { name: 'Push-ups' })).getByRole('button', { name: /^Push-ups/ }))
    await userEvent.click(within(screen.getByRole('listitem', { name: 'Push-ups' })).getByRole('button', { name: 'Undo set 2' }))
    expect(screen.queryByRole('heading', { name: /^Done/ })).not.toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Push-ups' })).getByText('1 / 2 sets')).toBeInTheDocument()
    expect(within(screen.getAllByRole('list')[0]).getByRole('listitem', { name: 'Push-ups' })).toBeInTheDocument() // Up next
  })

  test('− and + step the next set by one: reps and kg', async () => {
    await seedPullUps()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    await pushUps.findByText(/Last time/)
    await userEvent.click(pushUps.getByRole('button', { name: 'Less reps' }))
    await userEvent.click(pushUps.getByRole('button', { name: 'More kg' }))
    expect(pushUps.getByRole('textbox', { name: 'Reps of next set' })).toHaveValue('7')
    expect(pushUps.getByRole('textbox', { name: 'kg of next set' })).toHaveValue('21')
    expect(pushUps.getByRole('button', { name: 'Log set 1 · 7 × 21 kg' })).toBeInTheDocument()
  })

  test('without a history the planned reps are suggested, and reps-only exercises ask no kg', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', archived: false })
    await api.put('/api/plan/1').send({ weekday: 1, exerciseId: 1, sets: '3', reps: '12', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))

    expect(await pushUps.findByRole('textbox', { name: 'Reps of next set' })).toHaveValue('12')
    expect(pushUps.queryByRole('textbox', { name: 'kg of next set' })).not.toBeInTheDocument()
    expect(pushUps.queryByText(/Last time/)).not.toBeInTheDocument()
  })
})

describe('an exercise that tracks reps and bands', () => {
  /** Push-ups with bands: red (two of it), blue, black (archived since); last Monday 10 × red + blue, 8 × black. */
  async function seedBandPushUps() {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'bands', archived: false })
    await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
    await api.post('/api/bands').send({ name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 })
    await api.post('/api/bands').send({ name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1 })
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 10, bands: [1, 2] })
    await api.put('/api/days/2026-10-26/exercises/1/sets/2').send({ reps: 8, bands: [3] })
    await api.put('/api/bands/3').send({ name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1, archived: true })
    return api
  }

  test('last time shows the bands; the next set picks them as chips with their range, at most as many as owned; Log logs them', async () => {
    const api = await seedBandPushUps()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByText('10 × Red + Blue, 8 × Black')).toBeInTheDocument()
    expect(pushUps.queryByRole('textbox', { name: 'kg of next set' })).not.toBeInTheDocument()

    // Suggested from set 1 last time; the archived black is not offered.
    const next = within(pushUps.getByRole('group', { name: 'Bands of next set' }))
    expect(next.getByText('Red + Blue · 18–39 kg')).toBeInTheDocument()
    expect(next.getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'true')
    expect(next.queryByRole('button', { name: 'Black' })).not.toBeInTheDocument()
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 10 × Red + Blue' }))

    // A tap adds one more of a band, until they have no more of it: then none of it.
    await userEvent.click(next.getByRole('button', { name: 'Blue' }))
    await userEvent.click(next.getByRole('button', { name: 'Red' }))
    expect(next.getByText('Red + Red · 14–32 kg')).toBeInTheDocument()
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 2 · 10 × Red + Red' }))
    expect(next.getByText('Red + Red · 14–32 kg')).toBeInTheDocument() // like set 2 again
    await userEvent.click(next.getByRole('button', { name: 'Red' }))
    expect(next.getByText('No bands')).toBeInTheDocument()
    expect(pushUps.getByRole('button', { name: 'Log set 3 · 10 reps' })).toBeInTheDocument()

    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
        { setNumber: 1, reps: 10, weightKg: null, easierReps: null, timedReps: null, bands: [1, 2] },
        { setNumber: 2, reps: 10, weightKg: null, easierReps: null, timedReps: null, bands: [1, 1] },
      ]),
    )
  })

  test('every set at the top: the hint goes up from the strongest bands, and Use picks the next ones for the next set', async () => {
    await seedBandPushUps() // 10 × red + blue (28.5), 8 × black (30, archived since); planned 4–8
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const hint = await pushUps.findByLabelText('Next step')
    expect(hint).toHaveTextContent('Every set reached 4–8 reps last time: go up to Red + Red + Blue (25–55 kg).')
    await userEvent.click(within(hint).getByRole('button', { name: 'Use Red + Red + Blue' }))
    const next = within(await pushUps.findByRole('group', { name: 'Bands of next set' }))
    expect(next.getByText('Red + Red + Blue · 25–55 kg')).toBeInTheDocument()
    expect(pushUps.getByRole('button', { name: 'Log set 1 · 10 × Red + Red + Blue' })).toBeInTheDocument()
  })

  test('3 bands at most; a done set shows its bands and they can be corrected under Details', async () => {
    const api = await seedBandPushUps()
    await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
    await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 12, bands: [1, 1, 2] })
    await api.post('/api/bands').send({ name: 'Green', colour: 'green', minKg: 9, maxKg: 14, owned: 1 })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByRole('img', { name: 'Red + Red + Blue' })).toBeInTheDocument() // set 1's tile
    const next = within(await pushUps.findByRole('group', { name: 'Bands of next set' }))
    expect(next.getByText('Red + Red + Blue · 25–55 kg')).toBeInTheDocument()
    expect(next.getByRole('button', { name: 'Green' })).toBeDisabled() // a fourth band
    expect(next.getByRole('button', { name: 'Blue' })).toBeEnabled() // (to take it off)

    await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
    const set1 = within(pushUps.getByRole('group', { name: 'Bands of set 1' }))
    await userEvent.click(set1.getByRole('button', { name: 'Blue' }))
    expect(set1.getByText('Red + Red · 14–32 kg')).toBeInTheDocument()
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
        { setNumber: 1, reps: 12, weightKg: null, easierReps: null, timedReps: null, bands: [1, 1] },
      ]),
    )
  })

  test('bands picked for a done set while its reps are no number are sent at once with the reps it has; the reps once they are one', async () => {
    const api = await seedBandPushUps()
    await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
    await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 12, bands: [1] })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    await userEvent.click(await pushUps.findByRole('button', { name: 'Details' }))
    const reps = pushUps.getByRole('textbox', { name: 'Reps of set 1' })
    const set1 = within(pushUps.getByRole('group', { name: 'Bands of set 1' }))
    await set1.findByText('Red · 7–16 kg')

    await userEvent.type(reps, 'x')
    await userEvent.click(set1.getByRole('button', { name: 'Blue' }))
    expect(set1.getByText('Red + Blue · 18–39 kg')).toBeInTheDocument()
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toMatchObject([{ reps: 12, bands: [1, 2] }]))
    expect(reps).toHaveValue('12x') // still theirs to correct
    expect(reps).toHaveAttribute('aria-invalid', 'true')
    await userEvent.clear(reps)
    await userEvent.type(reps, '9')
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
        { setNumber: 1, reps: 9, weightKg: null, easierReps: null, timedReps: null, bands: [1, 2] },
      ]),
    )
  })

  test('done, its line under Done shows the sets with their bands', async () => {
    const api = await seedBandPushUps()
    await api.put('/api/plan/1').send({ weekday: 1, exerciseId: 1, sets: '2', reps: '4–8', notes: '', optional: false })
    await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 12, bands: [1, 2] })
    await api.put('/api/days/2026-11-02/exercises/1/sets/2').send({ reps: 10, bands: [1, 2] })
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('heading', { name: 'Done · 1' })
    expect(await within(screen.getByRole('listitem', { name: 'Push-ups' })).findByText('12, 10 × Red + Blue')).toBeInTheDocument()
  })

  test('stronger bands with fewer reps are a new best; Best shows the bands', async () => {
    const api = await seedBandPushUps()
    await api.put('/api/days/2026-10-19/exercises/1').send({ setsDone: 1 })
    await api.put('/api/days/2026-10-19/exercises/1/sets/1').send({ reps: 12, bands: [1, 1, 2] }) // 40: the record
    await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 15, bands: [1, 2] }) // more reps, weaker bands
    await api.put('/api/days/2026-11-02/exercises/1/sets/2').send({ reps: 4, bands: [3] }) // black (archived since): 30
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByText('12 × Red + Red + Blue')).toBeInTheDocument() // Best, 19 Oct
    expect(pushUps.queryByText('New best')).not.toBeInTheDocument()

    await userEvent.click(pushUps.getByRole('button', { name: 'Details' }))
    // A second red in set 1: as strong as the record (40), with more reps.
    await userEvent.click(within(pushUps.getByRole('group', { name: 'Bands of set 1' })).getByRole('button', { name: 'Red' }))
    expect(await pushUps.findByText('New best')).toBeInTheDocument()
    expect(pushUps.getAllByRole('img', { name: 'New best' })).toHaveLength(1) // on set 1
  })

  test('the hang timer logs a hang with the bands of the next set', async () => {
    const api = await seedBandPushUps()
    await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'seconds', track: 'bands', archived: false })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '2', reps: 'hold', notes: '', optional: false })
    await api.put('/api/days/2026-10-26/exercises/3').send({ setsDone: 1 })
    await api.put('/api/days/2026-10-26/exercises/3/sets/1').send({ reps: 20, bands: [2] })
    render(<TrainingPage today="2026-11-02" />)
    const holds = await bringUp('Dips')
    await holds.findByText('20 s × Blue')

    await userEvent.click(holds.getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    expect(sheet.getByText('with Blue')).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Start' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Start now' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Done' }))

    await vi.waitFor(async () => {
      const entry = (await api.get('/api/days/2026-11-02')).body.entries.find((e: { exerciseId: number }) => e.exerciseId === 3)
      expect(entry.details).toEqual([{ setNumber: 1, reps: 0, weightKg: null, easierReps: null, timedReps: null, bands: [2] }])
    })
  })
})

describe('an exercise the bands help with (assisted)', () => {
  /** Assisted push-ups with red and blue, planned 4–8; `last`: what the sets of last Monday held. */
  async function seedAssisted(last: { reps: number; bands?: number[] }[]) {
    const api = await seedMondayPlan()
    const exercise = { name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'bands', assisted: true, archived: false }
    await api.put('/api/exercises/1').send(exercise)
    await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 })
    await api.post('/api/bands').send({ name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 })
    if (last.length) await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: last.length })
    for (const [i, set] of last.entries()) await api.put(`/api/days/2026-10-26/exercises/1/sets/${i + 1}`).send(set)
    return api
  }
  const detailsToday = async (api: Awaited<ReturnType<typeof seedAssisted>>) => (await api.get('/api/days/2026-11-02')).body.entries[0].details

  test('every set at the top: less help, at last none; Use picks it, and the set without a band is a new best', async () => {
    const api = await seedAssisted([{ reps: 8, bands: [1] }])
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const hint = await pushUps.findByLabelText('Next step')
    expect(hint).toHaveTextContent('Every set reached 4–8 reps last time: less help, do it without a band.')
    const next = within(pushUps.getByRole('group', { name: 'Bands of next set' }))
    expect(next.getByRole('button', { name: 'No band' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(within(hint).getByRole('button', { name: 'Use no band' }))
    expect(next.getByRole('button', { name: 'No band' })).toHaveAttribute('aria-pressed', 'true')
    expect(next.getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 8 × no band' }))
    expect(await pushUps.findByText('New best')).toBeInTheDocument()
    expect(next.getByRole('button', { name: 'No band' })).toHaveAttribute('aria-pressed', 'true') // like set 1 again
    await vi.waitFor(async () =>
      expect(await detailsToday(api)).toEqual([{ setNumber: 1, reps: 8, weightKg: null, easierReps: null, timedReps: null, bands: null }]),
    )
  })

  test('a band tapped by mistake and off again: Log asks once more, it is not a set without help', async () => {
    await seedAssisted([])
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const next = within(await pushUps.findByRole('group', { name: 'Bands of next set' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of next set' }), '5')
    await userEvent.click(await next.findByRole('button', { name: 'Red' }))
    await userEvent.click(next.getByRole('button', { name: 'Red' }))
    expect(next.getByRole('button', { name: 'No band' })).toHaveAttribute('aria-pressed', 'false')
    expect(next.getByText('Pick the bands that help, or No band')).toBeInTheDocument()
    expect(pushUps.getByRole('button', { name: 'Log set 1' })).toBeDisabled()
  })

  test('the first time nothing says how much help: Log waits until bands, or No band, are picked', async () => {
    const api = await seedAssisted([])
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const next = within(await pushUps.findByRole('group', { name: 'Bands of next set' }))
    expect(next.getByText('Pick the bands that help, or No band')).toBeInTheDocument()
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of next set' }), '5')
    expect(pushUps.getByRole('button', { name: 'Log set 1' })).toBeDisabled()
    await userEvent.click(await next.findByRole('button', { name: 'Blue' }))
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 5 × Blue' }))

    // Under Details the band can go: a set done without help.
    await userEvent.click(await pushUps.findByRole('button', { name: 'Details' }))
    await userEvent.click(within(pushUps.getByRole('group', { name: 'Bands of set 1' })).getByRole('button', { name: 'No band' }))
    await vi.waitFor(async () => expect(await detailsToday(api)).toMatchObject([{ setNumber: 1, reps: 5, bands: null }]))
  })
})

test('an exercise with kg and bands: both are logged, more kg is suggested, and the bands stay as last time until changed', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted_bands', archived: false })
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
  await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 8, weightKg: 60, bands: [1] })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  expect(await pushUps.findByText('8 × 60 kg + Red')).toBeInTheDocument() // Last time

  await userEvent.click(pushUps.getByRole('button', { name: 'Use 62.5 kg' }))
  const next = within(pushUps.getByRole('group', { name: 'Bands of next set' }))
  expect(next.getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(next.getByRole('button', { name: 'Red' })) // their choice: one more
  await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 8 × 62.5 kg + Red + Red' }))
  expect(await pushUps.findByText('New best')).toBeInTheDocument()
  expect(pushUps.getByText('8 × 62.5')).toBeInTheDocument() // the tile, the bands after it as swatches
  await vi.waitFor(async () =>
    expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toEqual([
      { setNumber: 1, reps: 8, weightKg: 62.5, easierReps: null, timedReps: null, bands: [1, 1] },
    ]),
  )
})

test('a band picked for a done set with kg and bands while its kg are still being typed is sent with the kg it has', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted_bands', archived: false })
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 })
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-11-02/exercises/1/sets/1').send({ reps: 8, weightKg: 60 })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.click(await pushUps.findByRole('button', { name: 'Details' }))
  const kg = pushUps.getByRole('textbox', { name: 'kg of set 1' })
  await userEvent.type(kg, ',')
  expect(kg).toHaveValue('60,')
  await userEvent.click(await within(pushUps.getByRole('group', { name: 'Bands of set 1' })).findByRole('button', { name: 'Red' }))
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toMatchObject([{ reps: 8, weightKg: 60, bands: [1] }]))
  await userEvent.type(kg, '5')
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toMatchObject([{ reps: 8, weightKg: 60.5, bands: [1] }]))
})

test("a planned exercise can be skipped on purpose, which takes it out of the day's count", async () => {
  const api = await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(screen.getByRole('progressbar', { name: '0 of 1 done' })).toBeInTheDocument()

  await userEvent.click(within(pushUps).getByRole('button', { name: 'Skip' }))

  const skipped = within(screen.getByRole('listitem', { name: 'Push-ups' }))
  expect(skipped.getByText('skipped')).toBeInTheDocument()
  expect(skipped.queryByRole('button', { name: logSet })).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].skipped).toBe(true))
  expect(await screen.findByRole('row', { name: 'Chest 0 / 8' })).toBeInTheDocument()

  await userEvent.click(skipped.getByRole('button', { name: 'Undo skip' }))
  expect(within(screen.getByRole('listitem', { name: 'Push-ups' })).getByRole('button', { name: logSet })).toBeInTheDocument()
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].skipped).toBe(false))
})

test('offers no skip once sets are done, and none for extras', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
  await api.put('/api/days/2026-11-02/exercises/3').send({ setsDone: 0 })
  render(<TrainingPage today="2026-11-02" />)

  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(within(pushUps).queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('listitem', { name: 'Dips' })).queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument()
})

test('Log waits until it is known whether a set notes its reps', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', archived: false })
  const toApi = globalThis.fetch
  let answer = () => {}
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/exercises') await new Promise<void>((resolve) => (answer = resolve))
    return toApi(url, init)
  })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  expect(pushUps.getByRole('button', { name: logSet })).toBeDisabled()
  expect(screen.queryByRole('button', { name: /^Log set 1 of/ })).not.toBeInTheDocument() // (the + of Later today)

  answer()
  await userEvent.type(await pushUps.findByRole('textbox', { name: 'Reps of next set' }), '6')
  await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 6 reps' }))
  await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toMatchObject([{ setNumber: 1, reps: 6 }]))
})

test('the focus goes along: from a line of Later today and from Next to the card on top, from a done line to Fold and back', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'reps', track: 'bands', assisted: true, archived: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '1', reps: '8', notes: '', optional: false })
  render(<TrainingPage today="2026-11-02" />)
  const dips = await bringUp('Dips')
  expect(dips.getByRole('button', { name: 'Swap Dips' })).toHaveFocus() // (Log is off until a band, or none, is picked)
  await userEvent.click(dips.getByRole('button', { name: 'No band' }))
  await userEvent.click(dips.getByRole('button', { name: 'Log set 1 · 8 × no band' }))
  await userEvent.click(dips.getByRole('button', { name: /^Next: Push-ups/ }))
  expect(screen.getByRole('button', { name: 'Log set 1' })).toHaveFocus()

  const done = () => within(screen.getByRole('listitem', { name: 'Dips' }))
  await userEvent.click(done().getByRole('button', { name: /^Dips/ }))
  expect(done().getByRole('button', { name: 'Fold' })).toHaveFocus()
  await userEvent.click(done().getByRole('button', { name: 'Fold' }))
  expect(done().getByRole('button', { name: /^Dips/ })).toHaveFocus()
})

test('asks for seconds instead of reps for exercises measured in seconds', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'seconds', archived: false })
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })

  await userEvent.click(within(pushUps).getByRole('button', { name: 'Details' }))

  expect(await within(pushUps).findByRole('textbox', { name: 'Seconds of set 1' })).toBeInTheDocument()
})

test('the field says what it counts until there is a set to go by', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'seconds', track: 'amount', archived: false })
  await api.put('/api/days/2026-11-02/exercises/3').send({ setsDone: 0 })
  render(<TrainingPage today="2026-11-02" />)
  const dips = await bringUp('Dips')
  expect(dips.getByText('Seconds')).not.toHaveClass('sr-only')
  await userEvent.type(dips.getByRole('textbox', { name: 'Seconds of next set' }), '30')
  expect(dips.getByText('Seconds')).not.toHaveClass('sr-only') // (nothing jumps while typing)
  await userEvent.click(dips.getByRole('button', { name: 'Log set 1 · 30 s' }))
  expect(dips.getByText('Seconds')).toHaveClass('sr-only') // the button says it: "Log set 2 · 30 s"
})

test('after Undo set, and after Skip, the focus is on the button to go on with', async () => {
  await seedMondayPlan()
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1' }))
  await userEvent.click(pushUps.getByRole('button', { name: 'Undo set 1' }))
  expect(pushUps.getByRole('button', { name: 'Log set 1' })).toHaveFocus()
  await userEvent.click(pushUps.getByRole('button', { name: 'Skip' }))
  expect(within(screen.getByRole('listitem', { name: 'Bulgarian split squats' })).getByRole('button', { name: 'Log set 1' })).toHaveFocus()
})

test('does not offer archived exercises as extras', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'reps', archived: true })
  render(<TrainingPage today="2026-11-02" />)
  await screen.findByRole('listitem', { name: 'Push-ups' })

  const sheet = await openExtras()
  expect(extraNames(sheet)).toEqual([])
  expect(within(sheet).getByText('Every exercise is on this day already.')).toBeInTheDocument()
})

test('a weighted exercise shows its best so far and marks a set that beats it as a new best', async () => {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Weighted pull-ups', groupIds: [] })
  await api.put('/api/exercises/1').send({ name: 'Weighted pull-ups', groupIds: [], measure: 'reps', track: 'weighted', archived: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '3', reps: '3', notes: '', optional: false })
  await api.post('/api/milestones').send({ date: '2026-05-28', exerciseId: 1, reps: 1, weightKg: 36, note: 'Max pull' })
  render(<TrainingPage today="2026-11-02" />)

  const pullUps = await screen.findByRole('listitem', { name: 'Weighted pull-ups' })
  const kg = await within(pullUps).findByRole('textbox', { name: 'kg of next set' }) // (once the exercises are read)
  expect(pullUps).toHaveTextContent('Best, 28 May: 1 × 36 kg')
  await userEvent.type(kg, '30')
  await userEvent.click(within(pullUps).getByRole('button', { name: logSet }))
  expect(within(pullUps).queryByText('New best')).not.toBeInTheDocument()

  await userEvent.clear(within(pullUps).getByRole('textbox', { name: 'Reps of next set' }))
  await userEvent.type(within(pullUps).getByRole('textbox', { name: 'Reps of next set' }), '1')
  await userEvent.clear(within(pullUps).getByRole('textbox', { name: 'kg of next set' }))
  await userEvent.type(within(pullUps).getByRole('textbox', { name: 'kg of next set' }), '37,5')
  await userEvent.click(within(pullUps).getByRole('button', { name: logSet }))
  expect(within(pullUps).getByText('New best')).toBeInTheDocument()
  expect(within(pullUps).getAllByRole('img', { name: 'New best' })).toHaveLength(1) // on set 2 only
})

describe('effort (RPE)', () => {
  test('asked once sets are done: bouldering on its own, the rest together; tapping again clears', async () => {
    const api = await seedMondayPlan()
    await api.post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
    await api.put('/api/exercises/4').send({ name: 'Bouldering', groupIds: [], measure: 'reps', archived: false, ownEffort: true })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 4, sets: '1', reps: 'session', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    await screen.findByRole('listitem', { name: 'Bouldering' })
    expect(screen.queryByRole('group', { name: /^Effort/ })).not.toBeInTheDocument() // nothing done yet

    await userEvent.click(within(screen.getByRole('listitem', { name: 'Push-ups' })).getByRole('button', { name: logSet }))
    const training = await screen.findByRole('group', { name: 'Effort: Training' })
    await userEvent.click(within(training).getByRole('button', { name: 'RPE 7' }))
    expect(within(training).getByRole('button', { name: 'RPE 7' })).toHaveAttribute('aria-pressed', 'true')
    expect(training).toHaveTextContent('RPE 7, very hard')

    await userEvent.click(within(screen.getByRole('listitem', { name: 'Bouldering' })).getByRole('button', { name: 'Log set 1 of Bouldering' }))
    const bouldering = await screen.findByRole('group', { name: 'Effort: Bouldering' })
    expect(screen.getByRole('group', { name: 'Effort: Rest of the training' })).toBeInTheDocument()
    await userEvent.click(within(bouldering).getByRole('button', { name: 'RPE 9' }))
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.efforts).toEqual([
        { exerciseId: 0, rpe: 7 },
        { exerciseId: 4, rpe: 9 },
      ]),
    )

    await userEvent.click(within(screen.getByRole('group', { name: 'Effort: Rest of the training' })).getByRole('button', { name: 'RPE 7' }))
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.efforts).toEqual([{ exerciseId: 4, rpe: 9 }]))
  })
})

describe('progression and % of body weight', () => {
  test('every set at the top of the range: go up, and "Use" fills the next set', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted', archived: false, bodyweight: true })
    await api.put('/api/weights/2026-10-26').send({ kg: 80 })
    await api.put('/api/weights/2026-11-02').send({ kg: 80 })
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 8, weightKg: 20 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/2').send({ reps: 8, weightKg: 20 })
    await api.put('/api/days/2026-10-26/efforts/0').send({ rpe: 7 })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))

    expect(await pushUps.findByText(/Last time, Mon 26 Oct/)).toHaveTextContent('8, 8 × 20 kg · 125 % BW · RPE 7')
    const hint = pushUps.getByLabelText('Next step')
    expect(hint).toHaveTextContent('Every set reached 4–8 reps last time: go up to 22.5 kg. (128 % BW)')
    expect(within(hint).queryByRole('button', { name: /^Use/ })).not.toBeInTheDocument() // (it is under the kg field)
    await userEvent.click(pushUps.getByRole('button', { name: 'Use 22.5 kg' }))
    expect(pushUps.getByRole('textbox', { name: 'kg of next set' })).toHaveValue('22.5')
  })

  test('no progress in 4 hard sessions: a lighter week, and "Use" fills the next set', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
    for (const date of ['2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']) {
      await api.put(`/api/days/${date}/exercises/1`).send({ setsDone: 1 })
      await api.put(`/api/days/${date}/exercises/1/sets/1`).send({ reps: 6, weightKg: 40 })
      await api.put(`/api/days/${date}/efforts/0`).send({ rpe: 9 })
    }
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const hint = await pushUps.findByLabelText('Next step')
    expect(hint).toHaveTextContent('Lighter week at 35 kg: no progress in 4 sessions, and they were hard.')
    await userEvent.click(pushUps.getByRole('button', { name: 'Use 35 kg' }))
    const kg = pushUps.getByRole('textbox', { name: 'kg of next set' })
    expect(kg).toHaveValue('35')
    expect(pushUps.queryByRole('button', { name: /^Use/ })).not.toBeInTheDocument() // the field says it already
    expect(pushUps.getByRole('button', { name: 'More kg' })).toHaveFocus() // beside it, without the phone's keyboard
    await userEvent.type(kg, '.5')
    expect(pushUps.getByRole('button', { name: 'Use 35 kg' })).toBeInTheDocument()
  })

  test('in lb, the load the hint fills in is logged as its exact kg: no new best for the same 84 kg', async () => {
    const api = await seedMondayPlan()
    setUnits('imperial')
    await api.put('/api/settings').send({ units: 'imperial' }).expect(200)
    await api
      .put('/api/exercises/1')
      .send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
      .expect(200)
    for (const [date, weightKg] of [
      ['2026-09-21', 84],
      ['2026-09-28', 84],
      ['2026-10-05', 84],
      ['2026-10-12', 84],
      ['2026-10-19', 84],
      ['2026-10-26', 75],
    ] as const) {
      await api.put(`/api/days/${date}/exercises/1`).send({ setsDone: 1 })
      await api.put(`/api/days/${date}/exercises/1/sets/1`).send({ reps: 6, weightKg })
      await api.put(`/api/days/${date}/efforts/0`).send({ rpe: 9 })
    }
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    await userEvent.click(await pushUps.findByRole('button', { name: 'Use 185.19 lb' }))
    await userEvent.click(pushUps.getByRole('button', { name: logSet }))
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toMatchObject([{ reps: 6, weightKg: 84 }]))
    expect(pushUps.queryByRole('img', { name: 'New best' })).not.toBeInTheDocument()
  })

  test('the lighter week of kg added to body weight: "No kg" empties the field once none is left', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'weighted', archived: false, bodyweight: true })
    await api.put('/api/weights/2026-09-28').send({ kg: 80 })
    for (const date of ['2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']) {
      await api.put(`/api/days/${date}/exercises/1`).send({ setsDone: 1 })
      await api.put(`/api/days/${date}/exercises/1/sets/1`).send({ reps: 6, weightKg: 5 })
      await api.put(`/api/days/${date}/efforts/0`).send({ rpe: 9 })
    }
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const hint = await pushUps.findByLabelText('Next step')
    expect(hint).toHaveTextContent('Lighter week without added weight: no progress in 4 sessions, and they were hard.')
    expect(within(hint).queryByRole('button', { name: 'No kg' })).not.toBeInTheDocument() // (it is under the kg field)
    await userEvent.click(pushUps.getByRole('button', { name: 'No kg' }))
    expect(pushUps.getByRole('textbox', { name: 'kg of next set' })).toHaveValue('')
  })
})

describe('rest timer', () => {
  const bar = () => screen.queryByRole('group', { name: 'Rest timer', hidden: true })
  const pushUps = async () => within(await screen.findByRole('listitem', { name: 'Push-ups' }))

  test("logging a set starts it, with the plan's rest; the next one again; Undo set ends it", async () => {
    const api = await seedMondayPlan()
    await api.put('/api/plan/1').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8, 3 min rest', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    const card = await pushUps()
    expect(bar()).not.toBeInTheDocument()
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    expect(within(bar()!).getByRole('timer')).toHaveTextContent(/^Rest (3:00|2:5\d)$/)
    expect(within(bar()!).getByText('Push-ups')).toBeInTheDocument() // whose rest it is
    await userEvent.click(within(bar()!).getByRole('button', { name: 'Skip rest' }))
    expect(bar()).not.toBeInTheDocument()

    await userEvent.click(card.getByRole('button', { name: 'Log set 2' }))
    expect(bar()).toBeInTheDocument()
    await userEvent.click(card.getByRole('button', { name: 'Undo set 2' }))
    expect(bar()).not.toBeInTheDocument()
  })

  test('without a connection too', async () => {
    await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    const card = await pushUps()
    const online = globalThis.fetch
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    expect(bar()).toBeInTheDocument()
    vi.stubGlobal('fetch', online)
    await act(() => flush())
  })

  test('a set of a workout past midnight starts one too, on the day the page stays on', async () => {
    await seedMondayPlan()
    const { rerender } = render(<TrainingPage today="2026-11-02" opened="2026-11-02" date="2026-11-02" />)
    const card = await pushUps()
    rerender(<TrainingPage today="2026-11-03" opened="2026-11-02" date="2026-11-02" />) // (the phone was locked for a moment)
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    expect(bar()).toBeInTheDocument()
  })

  test('off, no set starts it', async () => {
    setRestTimer('off')
    await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    const card = await pushUps()
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    expect(card.getByRole('button', { name: 'Undo set 1' })).toBeInTheDocument()
    expect(bar()).not.toBeInTheDocument()
  })

  test('goes on after a reload, with the time left', async () => {
    const api = await seedMondayPlan()
    await showTestPerson(api)
    setRest({ exerciseId: 1, date: '2026-11-02', startedAt: Date.now() - 60_000, seconds: 180, usual: 180 })
    forgetKept() // what the page had in memory
    render(<TrainingPage today="2026-11-02" />)
    expect(within(bar()!).getByRole('timer')).toHaveTextContent(/^Rest (2:00|1:5\d)$/)
  })

  test("made longer, it can be kept as the exercise's own", async () => {
    const api = await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    const card = await pushUps()
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    expect(within(bar()!).queryByRole('button', { name: /^Keep/ })).not.toBeInTheDocument()
    await userEvent.click(within(bar()!).getByRole('button', { name: '+30 s' }))
    await userEvent.click(within(bar()!).getByRole('button', { name: 'Keep 2:30 for Push-ups' }))
    await waitFor(() => expect(within(bar()!).queryByRole('button', { name: /^Keep/ })).not.toBeInTheDocument())
    expect((await api.get('/api/exercises')).body[0]).toMatchObject({ name: 'Push-ups', restSeconds: 150 })

    await userEvent.click(card.getByRole('button', { name: 'Log set 2' }))
    expect(within(bar()!).getByRole('timer')).toHaveTextContent(/^Rest 2:(30|2\d)$/)
  })

  const dips = { name: 'Dips', groupIds: [1], measure: 'reps', track: 'amount', archived: false }
  async function addDips() {
    await userEvent.click(within(await openExtras()).getByRole('button', { name: 'Dips' }))
    return within(await screen.findByRole('listitem', { name: 'Dips' }))
  }

  test('a session logged as an extra starts none, and ends the one under way', async () => {
    await seedMondayPlan() // Dips: only its sets are counted
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await pushUps()).getByRole('button', { name: 'Log set 1' }))
    const session = await addDips()
    expect(bar()).toBeInTheDocument()
    await userEvent.click(session.getByRole('button', { name: 'Log set 1' }))
    expect(session.getByRole('button', { name: 'Undo set 1' })).toBeInTheDocument()
    expect(bar()).not.toBeInTheDocument()
  })

  test('the first boulder, which logs its session, ends the rest under way; the next ones leave one alone', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send({ ...dips, name: 'Bouldering', track: 'climbs' })
    await api
      .post('/api/gyms')
      .send({ name: 'Hall', colours: [{ name: 'Blue', swatch: 'blue' }] })
      .expect(201)
    await api.put('/api/days/2026-11-02/exercises/3').send({ setsDone: 0 })
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await pushUps()).getByRole('button', { name: 'Log set 1' }))
    const session = await bringUp('Bouldering')
    expect(bar()).toBeInTheDocument()
    await userEvent.click(await session.findByRole('button', { name: 'Blue, Flash: 0' }))
    expect(session.getByRole('button', { name: 'Undo session' })).toBeInTheDocument()
    expect(bar()).not.toBeInTheDocument()

    act(() => setRest({ exerciseId: 1, date: '2026-11-02', startedAt: Date.now(), seconds: 120, usual: 120 }))
    await userEvent.click(session.getByRole('button', { name: 'Blue, Flash: 1' }))
    expect(bar()).toBeInTheDocument()
  })

  test('removing the extra ends its rest', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send(dips)
    render(<TrainingPage today="2026-11-02" />)
    await pushUps()
    const extra = await addDips()
    await userEvent.click(extra.getByRole('button', { name: logSet }))
    expect(bar()).toBeInTheDocument()
    await userEvent.click(extra.getByRole('button', { name: 'Remove extra' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' })) // (its set goes with it)
    expect(bar()).not.toBeInTheDocument()
  })

  test('Undo set of another exercise leaves it; starting the hang timer ends it', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send({ ...dips, measure: 'seconds' })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '2', reps: 'hold', notes: '', optional: false })
    await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 1 })
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await pushUps()).getByRole('button', { name: 'Log set 1' }))
    await userEvent.click((await bringUp('Bulgarian split squats')).getByRole('button', { name: 'Undo set 1' }))
    expect(bar()).toBeInTheDocument()

    await userEvent.click((await bringUp('Dips')).getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    expect(bar()).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Start' }))
    expect(bar()).not.toBeInTheDocument()
  })

  test('skipping the last exercise still to do ends it, not while more sets of its own are left', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/plan/1').send({ weekday: 1, exerciseId: 1, sets: '2', reps: '4–8', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await pushUps()).getByRole('button', { name: 'Log set 1' }))
    await userEvent.click((await bringUp('Bulgarian split squats')).getByRole('button', { name: 'Skip' }))
    expect(bar()).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Undo skip' }))
    await userEvent.click((await bringUp('Push-ups')).getByRole('button', { name: 'Log set 2' }))
    expect(bar()).toBeInTheDocument()
    await userEvent.click((await bringUp('Bulgarian split squats')).getByRole('button', { name: 'Skip' }))
    expect(bar()).not.toBeInTheDocument()
  })

  test('a set the server refuses takes its rest back', async () => {
    await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    const card = await pushUps()
    const answered = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      init?.method === 'PUT' && String(url).endsWith('/exercises/1') ? Response.json({ error: 'No.' }, { status: 400 }) : answered(url, init),
    )
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(bar()).not.toBeInTheDocument())
  })

  test('after Skip the focus is on the Log button of its exercise', async () => {
    await seedMondayPlan()
    render(<TrainingPage today="2026-11-02" />)
    const card = await pushUps()
    await userEvent.click(card.getByRole('button', { name: 'Log set 1' }))
    await userEvent.click(within(bar()!).getByRole('button', { name: 'Skip rest' }))
    expect(card.getByRole('button', { name: 'Log set 2' })).toHaveFocus()
  })

  test('with sound, Log is the tap that allows it; leaving the page closes the audio', async () => {
    const audio = { resume: vi.fn(async () => {}), close: vi.fn(async () => {}) }
    const made = vi.fn(function () {
      return audio
    })
    vi.stubGlobal('AudioContext', made)
    onTestFinished(() => void Reflect.deleteProperty(globalThis, 'AudioContext'))
    setRestTimer('sound')
    await seedMondayPlan()
    const page = render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await pushUps()).getByRole('button', { name: 'Log set 1' }))
    expect(made).toHaveBeenCalledOnce()
    expect(audio.resume).toHaveBeenCalled()
    expect(audio.close).not.toHaveBeenCalled()
    page.unmount()
    expect(audio.close).toHaveBeenCalledOnce()
  })
})

test('a change made here to an exercise leaves the rest of it as the server has it, also from an older list', async () => {
  const api = await seedMondayPlan()
  const dips = { name: 'Dips', groupIds: [1], measure: 'seconds', track: 'amount', archived: false }
  await api.put('/api/exercises/3').send(dips)
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '5', reps: '10 s', notes: '', optional: false })
  render(<TrainingPage today="2026-11-02" />)
  const card = await bringUp('Dips')
  // changed since, on another phone
  const setting = { name: 'Edge', unit: 'mm', harder: 'less' }
  await api.put('/api/exercises/3').send({ ...dips, restSeconds: 210, setting, easier: 'Knees up' })

  await userEvent.click(card.getByRole('button', { name: 'Timer' }))
  const sheet = within(await screen.findByRole('dialog'))
  await userEvent.click(sheet.getByRole('button', { name: 'Settings' }))
  const hang = sheet.getByRole('textbox', { name: 'Hang (s, empty: count up)' })
  await userEvent.clear(hang)
  await userEvent.type(hang, '7')
  await userEvent.tab()
  const timer = { work: 7, reps: 1, restRep: 0, restSet: 120 }
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[2].timer).toEqual(timer))
  expect((await api.get('/api/exercises')).body[2]).toMatchObject({ restSeconds: 210, setting, easier: 'Knees up' })
  await userEvent.keyboard('{Escape}')

  await userEvent.click(card.getByRole('button', { name: logSet }))
  const bar = within(screen.getByRole('group', { name: 'Rest timer' }))
  await userEvent.click(bar.getByRole('button', { name: '+30 s' }))
  await userEvent.click(bar.getByRole('button', { name: /^Keep/ }))
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[2].restSeconds).toBe(150))
  expect((await api.get('/api/exercises')).body[2]).toMatchObject({ timer, setting, easier: 'Knees up' })
})

describe('hang timer', () => {
  test('offered for holds; a counted-up hang logs the set with its seconds', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'seconds', track: 'amount', archived: false })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '2', reps: 'hold', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    expect(within(await screen.findByRole('listitem', { name: 'Push-ups' })).queryByRole('button', { name: 'Timer' })).not.toBeInTheDocument()
    const holds = await bringUp('Dips')

    await userEvent.click(holds.getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    expect(sheet.getByText('Count up until you stop, 2:00 rest')).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Start' }))
    expect(sheet.getByText('Get ready')).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Start now' }))
    expect(sheet.getByText('Hang')).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Done' }))
    expect(sheet.getByText('Rest')).toBeInTheDocument()
    expect(sheet.getByText('Set 2 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Rest timer', hidden: true })).not.toBeInTheDocument() // it has its own rest

    await vi.waitFor(async () => {
      const entry = (await api.get('/api/days/2026-11-02')).body.entries.find((e: { exerciseId: number }) => e.exerciseId === 3)
      expect(entry.setsDone).toBe(1)
      expect(entry.details).toEqual([{ setNumber: 1, reps: 0, weightKg: null, easierReps: null, timedReps: null, bands: null }])
    })
  })

  test('a hang is logged with what the other fields of the next set hold, and not started while one holds no number', async () => {
    const api = await seedMondayPlan()
    const dips = { name: 'Dips', groupIds: [1], measure: 'seconds', track: 'weighted', easier: 'Knees up', archived: false }
    await api.put('/api/exercises/3').send(dips)
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '2', reps: 'hold', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    const holds = await bringUp('Dips')
    const kg = await holds.findByRole('textbox', { name: 'kg of next set' })
    await userEvent.type(holds.getByRole('textbox', { name: 'Knees up seconds of next set' }), '15')
    await userEvent.type(kg, '7.')
    expect(holds.getByRole('button', { name: 'Timer' })).toBeDisabled()
    await userEvent.type(kg, '5')

    await userEvent.click(holds.getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    await userEvent.click(sheet.getByRole('button', { name: 'Start' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Start now' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Done' }))
    await vi.waitFor(async () => {
      const entry = (await api.get('/api/days/2026-11-02')).body.entries.find((e: { exerciseId: number }) => e.exerciseId === 3)
      expect(entry.details).toEqual([{ setNumber: 1, reps: 0, weightKg: 7.5, easierReps: 15, timedReps: null, bands: null }])
    })
  })

  test('of an exercise that counts reps the set is logged with the reps typed, not with the seconds held', async () => {
    const api = await seedMondayPlan()
    const timer = { work: null, reps: 1, restRep: 0, restSet: 60 }
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', archived: false, timer })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    await userEvent.type(await pushUps.findByRole('textbox', { name: 'Reps of next set' }), '6')
    await userEvent.click(pushUps.getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    expect(sheet.getByText('Each finished set is logged.')).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Start' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Start now' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Done' }))
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].details).toMatchObject([{ setNumber: 1, reps: 6 }]))
  })

  test('its settings are saved with the exercise', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'seconds', track: 'amount', archived: false })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '5', reps: '10 s, 3 min rest', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await bringUp('Dips')).getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    expect(sheet.getByText('10 s hang, 3:00 rest')).toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Settings' }))
    const hang = sheet.getByRole('textbox', { name: 'Hang (s, empty: count up)' })
    await userEvent.clear(hang)
    await userEvent.type(hang, '7')
    await userEvent.tab()
    expect(sheet.getByText('7 s hang, 3:00 rest')).toBeInTheDocument()
    await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[2].timer).toEqual({ work: 7, reps: 1, restRep: 0, restSet: 180 }))
  })

  test('more hangs than a timer takes go back to what they were, and the next setting is saved', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'seconds', track: 'amount', archived: false })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '5', reps: '10 s, 3 min rest', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await bringUp('Dips')).getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    await userEvent.click(sheet.getByRole('button', { name: 'Settings' }))
    const hangs = () => sheet.getByRole('textbox', { name: 'Hangs per set' })
    await userEvent.clear(hangs())
    await userEvent.type(hangs(), '500')
    await userEvent.tab()
    expect(hangs()).toHaveValue('1')

    const rest = () => sheet.getByRole('textbox', { name: 'Rest between sets (s)' })
    await userEvent.clear(rest())
    await userEvent.type(rest(), '90')
    await userEvent.tab()
    await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[2].timer).toEqual({ work: 10, reps: 1, restRep: 0, restSet: 90 }))
    expect(screen.queryByRole('alert', { hidden: true })).not.toBeInTheDocument()
  })

  test('two of its settings left quickly are both saved, though the first is slower on its way', async () => {
    const api = await seedMondayPlan()
    await api.put('/api/exercises/3').send({ name: 'Dips', groupIds: [1], measure: 'seconds', track: 'amount', archived: false })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 3, sets: '5', reps: '10 s, 3 min rest', notes: '', optional: false })
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await bringUp('Dips')).getByRole('button', { name: 'Timer' }))
    const sheet = within(await screen.findByRole('dialog'))
    await userEvent.click(sheet.getByRole('button', { name: 'Settings' }))
    const toApi = globalThis.fetch
    let first = true
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT' && first) {
        first = false
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      return toApi(url, init)
    })
    for (const [name, text] of [
      ['Hangs per set', '3'],
      ['Rest between sets (s)', '90'],
    ]) {
      const field = sheet.getByRole('textbox', { name })
      await userEvent.clear(field)
      await userEvent.type(field, text)
      await userEvent.tab()
    }
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
    expect((await api.get('/api/exercises')).body[2].timer).toMatchObject({ reps: 3, restSet: 90 })
  })
})

describe('an exercise with a setting (pike push-ups: feet to hands, less is harder)', () => {
  async function seedPike() {
    const api = await seedMondayPlan()
    const setting = { name: 'Feet to hands', unit: 'cm', harder: 'less' }
    await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', archived: false, setting })
    // Last Monday: 8, 8 at 60 cm
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 8 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/2').send({ reps: 8 })
    await api.put('/api/days/2026-10-26/exercises/1/setting').send({ value: 60 })
    return api
  }

  test('shows the value kept from last time; a harder one is saved from today on and counts for records', async () => {
    const api = await seedPike()
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const field = await pushUps.findByRole('textbox', { name: 'Feet to hands of Push-ups' })
    expect(field).toHaveValue('60')
    expect(pushUps.getByText(/since 26 Oct/)).toBeInTheDocument()
    expect(pushUps.getByText('8, 8 reps · 60 cm')).toBeInTheDocument()
    expect(pushUps.getByLabelText('Next step')).toHaveTextContent('make it harder: feet to hands below 60 cm')

    await userEvent.clear(field)
    await userEvent.type(field, '55{Enter}')
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].setting).toEqual({ value: 55, since: '2026-11-02' }))
    expect(await pushUps.findByText(/changed today/)).toBeInTheDocument()
    expect(pushUps.getByLabelText('Next step')).toHaveTextContent('Harder setting than last time (60 cm → 55 cm)')

    // Fewer reps at the harder setting are still a new best.
    await userEvent.clear(pushUps.getByRole('textbox', { name: 'Reps of next set' }))
    await userEvent.type(pushUps.getByRole('textbox', { name: 'Reps of next set' }), '6')
    await userEvent.click(pushUps.getByRole('button', { name: 'Log set 1 · 6 reps' }))
    expect(await pushUps.findByText('New best')).toBeInTheDocument()

    // A week later it is still 55 cm.
    expect((await api.get('/api/days/2026-11-09')).body.entries[0].setting).toEqual({ value: 55, since: '2026-11-02' })
  })

  test('typed and Training left with the field still open: it is saved', async () => {
    const api = await seedPike()
    const { unmount } = render(<TrainingPage today="2026-11-02" />)
    const field = await screen.findByRole('textbox', { name: 'Feet to hands of Push-ups' })
    await userEvent.clear(field)
    await userEvent.type(field, '55')
    unmount()
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].setting).toEqual({ value: 55, since: '2026-11-02' }))
  })

  test('emptied on the day it changed, the change is taken back', async () => {
    const api = await seedPike()
    await api.put('/api/days/2026-11-02/exercises/1/setting').send({ value: 55 })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    const field = await pushUps.findByRole('textbox', { name: 'Feet to hands of Push-ups' })
    expect(field).toHaveValue('55')
    await userEvent.clear(field)
    await userEvent.tab()
    await vi.waitFor(() => expect(pushUps.getByRole('textbox', { name: 'Feet to hands of Push-ups' })).toHaveValue('60'))
    expect((await api.get('/api/days/2026-11-02')).body.entries[0].setting).toEqual({ value: 60, since: '2026-10-26' })
  })

  test('with a step, the hint suggests the next value and Use sets it from today on', async () => {
    const api = await seedPike()
    await api.put('/api/exercises/1').send({
      name: 'Push-ups',
      groupIds: [1],
      measure: 'reps',
      track: 'amount',
      archived: false,
      setting: { name: 'Feet to hands', unit: 'cm', harder: 'less', step: 5 },
    })
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByLabelText('Next step')).toHaveTextContent('make it harder, try 55 cm')
    await userEvent.click(pushUps.getByRole('button', { name: 'Use 55 cm' }))
    expect(await pushUps.findByText(/changed today/)).toBeInTheDocument()
    expect(pushUps.getByRole('textbox', { name: 'Feet to hands of Push-ups' })).toHaveValue('55')
    await vi.waitFor(async () =>
      expect((await api.get('/api/milestones')).body).toMatchObject([{ date: '2026-11-02', note: 'Harder: feet to hands 55 cm (was 60 cm)' }]),
    )
  })

  test('the first value asks once what it was before, for the sets logged before', async () => {
    const api = await seedPike()
    await api.put('/api/days/2026-10-26/exercises/1/setting').send({ value: null }) // nothing noted yet
    render(<TrainingPage today="2026-11-02" />)
    const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
    expect(await pushUps.findByText(/not set yet/)).toBeInTheDocument()
    expect(pushUps.queryByText(/Before today it was/)).not.toBeInTheDocument()

    await userEvent.type(pushUps.getByRole('textbox', { name: 'Feet to hands of Push-ups' }), '55{Enter}')
    const before = await pushUps.findByRole('textbox', { name: 'Feet to hands of Push-ups before today' })
    await userEvent.type(before, '60')
    await userEvent.click(pushUps.getByRole('button', { name: 'Save' }))
    expect(await pushUps.findByText('8, 8 reps · 60 cm')).toBeInTheDocument() // last time, at what it was
    expect(pushUps.queryByText(/Before today it was/)).not.toBeInTheDocument()
    expect((await api.get('/api/exercises/1/sessions')).body.map((s: { setting: number }) => s.setting)).toEqual([60])
  })
})

test('a tracked exercise without a setting can get one from its card', async () => {
  const api = await seedMondayPlan()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'amount', archived: false })
  render(<TrainingPage today="2026-11-02" />)
  const pushUps = within(await screen.findByRole('listitem', { name: 'Push-ups' }))
  await userEvent.click(await pushUps.findByRole('button', { name: 'Details' }))
  await userEvent.click(pushUps.getByRole('button', { name: /Add a setting/ }))
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Setting' }), 'Feet to hands')
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Setting unit' }), 'cm')
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Setting step' }), '5')
  await userEvent.tab()
  await userEvent.click(pushUps.getByRole('button', { name: 'Done' }))
  expect(await pushUps.findByRole('textbox', { name: 'Feet to hands of Push-ups' })).toHaveValue('')
  expect(pushUps.queryByRole('button', { name: /Add a setting/ })).not.toBeInTheDocument()
  expect((await api.get('/api/exercises')).body[0].setting).toEqual({ name: 'Feet to hands', unit: 'cm', harder: 'less', step: 5 })
})

test('on a holiday the date line says so, and a session it keeps apart says it is kept apart from the usual one', async () => {
  const api = await seedMondayPlan()
  const { id } = (await api.post('/api/holidays').send({ startsOn: '2026-11-02', endsOn: '2026-11-08', note: '' })).body
  await api.put(`/api/holidays/${id}/apart/1`).set('X-Pumpernickel', '1') // push-ups done differently there
  render(<TrainingPage today="2026-11-02" />)

  const pushUps = await screen.findByRole('listitem', { name: 'Push-ups' })
  expect(pushUps).toHaveTextContent('4 × 4–8 · Alternate with split squats · Kept apart from your usual Push-ups')
  expect(screen.getByText('Holiday 2 Nov 2026 – 8 Nov 2026')).toBeVisible() // its dates as text, for touch and screen readers too
  expect(screen.getByRole('listitem', { name: 'Bulgarian split squats' })).not.toHaveTextContent('Kept apart')
})

describe('bouldering, with the colours of the gym', () => {
  const hall = {
    name: 'Hall',
    colours: [
      { name: 'Yellow', swatch: 'yellow' },
      { name: 'Green', swatch: 'green' },
      { name: 'Blue', swatch: 'blue' },
    ],
  }
  /** Bouldering (1) alone on Mondays, noting boulders per colour; the hall's colours are 1 Yellow, 2 Green, 3 Blue. */
  async function seedBouldering(...gyms: object[]) {
    const api = startTestApi()
    await api.post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
    await api.put('/api/exercises/1').send({ name: 'Bouldering', groupIds: [], measure: 'reps', archived: false, track: 'climbs' })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '1', reps: 'session', notes: '', optional: false })
    for (const gym of gyms) await api.post('/api/gyms').send(gym).expect(201)
    return api
  }
  const climb = (api: Awaited<ReturnType<typeof seedBouldering>>, date: string, colourId: number, flashes: number, sends = 0, tries = 0) =>
    api.put(`/api/days/${date}/exercises/1/climbs/${colourId}`).send({ flashes, sends, tries }).expect(204)
  const card = async () => within(await screen.findByRole('listitem', { name: 'Bouldering' }))

  /** The page comes to the front again. */
  function backOnPage() {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
  }

  test('each tap counts a boulder and the first logs the session; "Take boulders off" takes one off', async () => {
    const api = await seedBouldering(hall)
    render(<TrainingPage today="2026-11-02" />)
    const bouldering = await card()
    const boulders = within(await bouldering.findByRole('group', { name: 'Boulders: Bouldering' }))
    expect(boulders.getAllByRole('group').map((row) => row.getAttribute('aria-label'))).toEqual(['Yellow', 'Green', 'Blue'])
    expect(bouldering.queryByRole('textbox')).not.toBeInTheDocument() // no reps to note

    await userEvent.click(boulders.getByRole('button', { name: 'Yellow, Flash: 0' }))
    await userEvent.click(boulders.getByRole('button', { name: 'Yellow, Flash: 1' }))
    await userEvent.click(boulders.getByRole('button', { name: 'Green, Sent: 0' }))
    await userEvent.click(boulders.getByRole('button', { name: 'Blue, Tried: 0' }))
    expect(bouldering.getByText('Just done')).toBeInTheDocument()
    expect(bouldering.queryByText('New best')).not.toBeInTheDocument() // the first session: nothing to beat yet

    const takeBack = boulders.getByRole('button', { name: 'Take boulders off' })
    await userEvent.click(takeBack)
    expect(boulders.getByRole('button', { name: 'Yellow, Tried: 0, take one off' })).toBeDisabled()
    await userEvent.click(boulders.getByRole('button', { name: 'Yellow, Flash: 2, take one off' }))
    await userEvent.click(takeBack)
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body.entries).toMatchObject([
        {
          setsDone: 1,
          climbs: [
            { colourId: 1, flashes: 1, sends: 0, tries: 0 },
            { colourId: 2, flashes: 0, sends: 1, tries: 0 },
            { colourId: 3, flashes: 0, sends: 0, tries: 1 },
          ],
        },
      ]),
    )
  })

  test('the first top of a harder colour is a new best, not one only tried; a done session shows it in its row', async () => {
    const api = await seedBouldering(hall)
    await climb(api, '2026-10-26', 1, 0, 2)
    await climb(api, '2026-11-02', 1, 3)
    await climb(api, '2026-11-02', 3, 0, 0, 4)
    const page = render(<TrainingPage today="2026-11-02" />)
    let row = await card()
    expect(await row.findByText('up to Yellow, 3 topped')).toBeInTheDocument()
    expect(row.queryByRole('img', { name: 'New best' })).not.toBeInTheDocument()

    await userEvent.click(row.getByRole('button', { name: /Bouldering/ }))
    row = await card()
    expect(row.getByText('Hardest before: Yellow')).toBeInTheDocument()
    await userEvent.click(row.getByRole('button', { name: 'Green, Sent: 0' }))
    expect(row.getByText('New best')).toBeInTheDocument()
    page.unmount()
    render(<TrainingPage today="2026-11-02" />)
    expect(await (await card()).findByText('up to Green, 4 topped')).toBeInTheDocument()
    expect((await card()).getByRole('img', { name: 'New best' })).toBeInTheDocument()
  })

  test("with several gyms the card starts with the last session's, and another can be picked; one alone is not asked for", async () => {
    const api = await seedBouldering(hall, { name: 'Cellar', colours: [{ name: 'Purple', swatch: 'purple' }] })
    await climb(api, '2026-10-26', 4, 1)
    render(<TrainingPage today="2026-11-02" />)
    const bouldering = await card()
    const gym = await bouldering.findByRole('combobox', { name: 'Gym' })
    expect(gym).toHaveDisplayValue('Cellar')
    expect(bouldering.getByRole('group', { name: 'Purple' })).toBeInTheDocument()
    await userEvent.selectOptions(gym, 'Hall')
    expect(bouldering.queryByRole('group', { name: 'Purple' })).not.toBeInTheDocument()
    await userEvent.click(bouldering.getByRole('button', { name: 'Blue, Flash: 0' }))
    expect(gym).toHaveDisplayValue('Hall')
    cleanup()

    const [, cellar] = (await api.get('/api/gyms')).body
    await api
      .put('/api/gyms/2')
      .send({ ...cellar, archived: true })
      .expect(200)
    render(<TrainingPage today="2026-11-09" />)
    expect(await (await card()).findByRole('group', { name: 'Blue' })).toBeInTheDocument()
    expect((await card()).queryByRole('combobox', { name: 'Gym' })).not.toBeInTheDocument()
  })

  test('an archived colour is not offered, but stays on a day with boulders of it', async () => {
    const api = await seedBouldering(hall)
    await climb(api, '2026-10-26', 3, 1)
    const [gym] = (await api.get('/api/gyms')).body
    gym.colours[2].archived = true
    await api.put('/api/gyms/1').send(gym).expect(200)
    render(<TrainingPage today="2026-11-02" />)
    expect(await (await card()).findByRole('group', { name: 'Green' })).toBeInTheDocument()
    expect((await card()).queryByRole('group', { name: 'Blue' })).not.toBeInTheDocument()
    cleanup()
    render(<TrainingPage today="2026-10-26" />)
    await userEvent.click((await card()).getByRole('button', { name: /Bouldering/ }))
    expect(await (await card()).findByRole('button', { name: 'Blue, Flash: 1' })).toBeInTheDocument()
  })

  test('a day with boulders of a gym archived since shows them and starts with that gym', async () => {
    const api = await seedBouldering(hall, { name: 'Cellar', colours: [{ name: 'Purple', swatch: 'purple' }] })
    await climb(api, '2026-10-26', 4, 2)
    const [, cellar] = (await api.get('/api/gyms')).body
    await api
      .put('/api/gyms/2')
      .send({ ...cellar, archived: true })
      .expect(200)
    render(<TrainingPage today="2026-10-26" />)
    expect(await (await card()).findByText('up to Purple, 2 topped')).toBeInTheDocument()
    await userEvent.click((await card()).getByRole('button', { name: /Bouldering/ }))
    expect(await (await card()).findByRole('combobox', { name: 'Gym' })).toHaveDisplayValue('Cellar')
    expect((await card()).getByRole('button', { name: 'Purple, Flash: 2' })).toBeInTheDocument()
  })

  test('taking a session with boulders back asks first; one without does not', async () => {
    const api = await seedBouldering(hall)
    await climb(api, '2026-11-02', 1, 3, 1, 2)
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await card()).getByRole('button', { name: /Bouldering/ }))
    const setsDone = async () => (await api.get('/api/days/2026-11-02')).body.entries[0].setsDone

    await userEvent.click((await card()).getByRole('button', { name: 'Undo session' }))
    let dialog = within(await screen.findByRole('alertdialog', { name: 'Undo the session?' }))
    expect(dialog.getByText('Its 6 boulders go with it.')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Keep' }))
    expect(await setsDone()).toBe(1)
    await userEvent.click((await card()).getByRole('button', { name: 'Undo session' }))
    dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Undo' }))
    await vi.waitFor(async () => expect(await setsDone()).toBe(0))

    await userEvent.click((await card()).getByRole('button', { name: 'Log session' }))
    await userEvent.click((await card()).getByRole('button', { name: 'Undo session' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await vi.waitFor(async () => expect(await setsDone()).toBe(0))
  })

  test('back on the page the day is loaded again, so a tap adds to what another device noted; a note left as it was stays theirs', async () => {
    const api = await seedBouldering(hall)
    await climb(api, '2026-11-02', 1, 1)
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click((await card()).getByRole('button', { name: /Bouldering/ }))
    const note = screen.getByRole('textbox', { name: 'Note for the day' })
    await climb(api, '2026-11-02', 1, 4, 2)
    await api.put('/api/days/2026-11-02/note').send({ note: 'Slabs' }).expect(204)
    backOnPage()
    await userEvent.click(await (await card()).findByRole('button', { name: 'Yellow, Flash: 4' }))
    expect(note).toHaveValue('Slabs')
    await userEvent.click(note)
    await userEvent.tab()
    await vi.waitFor(async () =>
      expect((await api.get('/api/days/2026-11-02')).body).toMatchObject({
        note: 'Slabs',
        entries: [{ climbs: [{ colourId: 1, flashes: 5, sends: 2, tries: 0 }] }],
      }),
    )
  })

  test('back on the page without a connection the boulders tapped since the day was loaded stay', async () => {
    const api = await seedBouldering(hall)
    render(<TrainingPage today="2026-11-02" />)
    await userEvent.click(await (await card()).findByRole('button', { name: 'Yellow, Flash: 0' }))
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].climbs).toHaveLength(1))
    const refused = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', refused)
    backOnPage()
    await vi.waitFor(() => expect(refused).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50)) // (the saved answer, from before the tap, would show by now)
    expect((await card()).getByRole('button', { name: 'Yellow, Flash: 1' })).toBeInTheDocument()
  })

  test('taking an extra with boulders out of the day asks first too', async () => {
    const api = await seedBouldering(hall)
    await climb(api, '2026-11-03', 1, 1) // a Tuesday: not planned
    render(<TrainingPage today="2026-11-03" />)
    await userEvent.click((await card()).getByRole('button', { name: /Bouldering/ }))
    await userEvent.click((await card()).getByRole('button', { name: 'Remove extra' }))
    const dialog = within(await screen.findByRole('alertdialog', { name: 'Undo the session?' }))
    expect(dialog.getByText('Its boulder goes with it.')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Undo' }))
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-03')).body.entries).toEqual([]))
  })

  test('boulders of two gyms on one day: a part per gym, each with its own hardest', async () => {
    const api = await seedBouldering(hall, { name: 'Cellar', colours: [{ name: 'Purple', swatch: 'purple' }] })
    await climb(api, '2026-11-02', 1, 3)
    await climb(api, '2026-11-02', 2, 0, 2)
    await climb(api, '2026-11-02', 4, 0, 0, 1)
    render(<TrainingPage today="2026-11-02" />)
    expect(await (await card()).findByText('Hall: up to Green, 5 topped · Cellar: 1 tried')).toBeInTheDocument()
  })

  test('an archived colour whose name is used again is told apart', async () => {
    const api = await seedBouldering(hall)
    await climb(api, '2026-11-02', 3, 1)
    const [gym] = (await api.get('/api/gyms')).body
    gym.colours[2].archived = true
    gym.colours.push({ name: 'Blue', swatch: 'blue', archived: false })
    await api.put('/api/gyms/1').send(gym).expect(200)
    render(<TrainingPage today="2026-11-02" />)
    expect(await (await card()).findByText('up to Blue (archived), 1 topped')).toBeInTheDocument()
    await userEvent.click((await card()).getByRole('button', { name: /Bouldering/ }))
    const rows = within(await (await card()).findByRole('group', { name: 'Boulders: Bouldering' })).getAllByRole('group')
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual(['Yellow', 'Green', 'Blue (archived)', 'Blue'])
  })

  test('without a gym the card offers to set one up; the session can be logged all the same', async () => {
    const api = await seedBouldering()
    render(<TrainingPage today="2026-11-02" />)
    const bouldering = await card()
    await userEvent.click(await bouldering.findByRole('button', { name: 'Set up your gym' }))
    expect(window.location.pathname + window.location.search).toBe('/more/exercises/gyms?add=1')
    await userEvent.click(bouldering.getByRole('button', { name: 'Log session' }))
    await userEvent.click(bouldering.getByRole('button', { name: 'Log another session' }))
    await vi.waitFor(async () => expect((await api.get('/api/days/2026-11-02')).body.entries[0].setsDone).toBe(2))
  })
})
