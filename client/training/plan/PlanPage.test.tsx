import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { PlanPage } from './PlanPage.tsx'
import { notifySynced } from '../../offline/status.ts'
import { startTestApi } from '../../testing/test-api.ts'

async function seed() {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: 'Alternate', optional: false })
  await api.post('/api/plan').send({ weekday: 3, exerciseId: 2, sets: '3–4', reps: '8–12', notes: '', optional: true })
  return api
}

/** fetch() with the request for method and url answered by answer (default: the API's own answer, once released). */
function holdRequest(method: string, url: string | RegExp, answer?: () => Response | Promise<Response>) {
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') !== method || !(typeof url === 'string' ? path === url : url.test(path))) return toApi(path, init)
    await released
    return answer ? answer() : toApi(path, init)
  })
  return release
}

test('shows the plan per weekday', async () => {
  await seed()
  render(<PlanPage />)

  const monday = await screen.findByRole('region', { name: 'Monday' })
  const pushUps = await within(monday).findByRole('group', { name: 'Push-ups' })
  expect(within(pushUps).getByRole('textbox', { name: 'Sets' })).toHaveValue('4')
  expect(within(pushUps).getByRole('textbox', { name: 'Reps' })).toHaveValue('4–8')
  expect(within(pushUps).getByRole('textbox', { name: 'Notes' })).toHaveValue('Alternate')
  expect(within(pushUps).getByRole('switch', { name: 'Optional' })).not.toBeChecked()

  const wednesday = screen.getByRole('region', { name: 'Wednesday' })
  expect(within(wednesday).getByRole('group', { name: 'Dips' })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Tuesday' })).queryByRole('group')).not.toBeInTheDocument()
})

test('saves changed fields of an entry', async () => {
  const api = await seed()
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })

  const sets = within(pushUps).getByRole('textbox', { name: 'Sets' })
  await userEvent.clear(sets)
  await userEvent.type(sets, '5')
  await userEvent.tab()
  await userEvent.click(within(pushUps).getByRole('switch', { name: 'Optional' }))

  expect(within(pushUps).getByRole('switch', { name: 'Optional' })).toBeChecked()
  await vi.waitFor(async () => {
    const saved = await api.get('/api/plan')
    expect(saved.body[0]).toMatchObject({ sets: '5', reps: '4–8', optional: true })
  })
})

test('removed with a change of it still waiting for the one before: that one is not sent, and nothing is said to be missing', async () => {
  await seed()
  render(<PlanPage />)
  const pushUps = within(await screen.findByRole('group', { name: 'Push-ups' }))
  const answer = holdRequest('PUT', '/api/plan/1')
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Sets' }), '–5')
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Notes' }), '!')
  await userEvent.click(pushUps.getByRole('button', { name: 'Remove' }))
  answer()
  await vi.waitFor(() => expect(screen.queryByRole('group', { name: 'Push-ups' })).not.toBeInTheDocument())
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('the focus goes on to the next entry when one is removed, and to New plan or New holiday when one is deleted', async () => {
  const api = await seed()
  await api.post('/api/plans').send({ startsOn: '2030-01-07', note: 'Later' }).expect(201)
  await api.post('/api/holidays').send({ startsOn: '2030-02-01', endsOn: '2030-02-10', note: 'Ski' }).expect(201)
  render(<PlanPage />)
  const entry = async (name: string) => within(await screen.findByRole('group', { name }))
  await userEvent.click((await entry('Push-ups')).getByRole('button', { name: 'Remove' }))
  await vi.waitFor(async () => expect((await entry('Dips')).getByRole('button', { name: 'Remove' })).toHaveFocus())

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Plan to show' }), '2')
  await userEvent.click(await screen.findByRole('button', { name: 'Delete plan' }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'New plan' })).toHaveFocus())

  await userEvent.click(screen.getByRole('button', { name: /Ski/ }))
  await userEvent.click(await screen.findByRole('button', { name: 'Delete holiday' }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'New holiday' })).toHaveFocus())
})

test('an entry added after the last one was removed is saved, though SQLite gives it the same id', async () => {
  const api = await seed()
  render(<PlanPage />)
  const wednesday = within(await screen.findByRole('region', { name: 'Wednesday' }))
  await userEvent.click(within(await wednesday.findByRole('group', { name: 'Dips' })).getByRole('button', { name: 'Remove' }))
  await vi.waitFor(() => expect(wednesday.queryByRole('group', { name: 'Dips' })).not.toBeInTheDocument())
  await userEvent.selectOptions(wednesday.getByRole('combobox', { name: 'Exercise to add' }), 'Dips')
  await userEvent.click(wednesday.getByRole('button', { name: 'Add' }))
  await userEvent.type(within(await wednesday.findByRole('group', { name: 'Dips' })).getByRole('textbox', { name: 'Sets' }), '7')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/plan')).body[1]).toMatchObject({ id: 2, sets: '7' }))
})

test('adds an exercise to a weekday', async () => {
  const api = await seed()
  render(<PlanPage />)
  const tuesday = await screen.findByRole('region', { name: 'Tuesday' })
  await within(tuesday).findByRole('option', { name: 'Dips' })

  await userEvent.selectOptions(within(tuesday).getByRole('combobox', { name: 'Exercise to add' }), 'Dips')
  await userEvent.click(within(tuesday).getByRole('button', { name: 'Add' }))

  expect(await within(tuesday).findByRole('group', { name: 'Dips' })).toBeInTheDocument()
  const saved = await api.get('/api/plan')
  expect(saved.body).toContainEqual({ id: 3, weekday: 2, exerciseId: 2, sets: '', reps: '', notes: '', optional: false, minutes: null, apart: false })
})

test('removes an entry from the plan', async () => {
  const api = await seed()
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })

  await userEvent.click(within(pushUps).getByRole('button', { name: 'Remove' }))

  await vi.waitFor(() => expect(screen.queryByRole('group', { name: 'Push-ups' })).not.toBeInTheDocument())
  const saved = await api.get('/api/plan')
  expect(saved.body.map((entry: { id: number }) => entry.id)).toEqual([2])
})

test('does not offer archived exercises for the plan', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Old exercise', groupIds: [] })
  await api.put('/api/exercises/3').send({ name: 'Old exercise', groupIds: [], measure: 'reps', archived: true })
  render(<PlanPage />)
  const monday = await screen.findByRole('region', { name: 'Monday' })
  await within(monday).findByRole('option', { name: 'Dips' })

  expect(within(monday).queryByRole('option', { name: 'Old exercise' })).not.toBeInTheDocument()
})

test('weekly volume: groups below the zone get exercises to add, groups above show where their sets come from', async () => {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Back' })
  await api.post('/api/groups').send({ name: 'Triceps' })
  await api.post('/api/exercises').send({ name: 'Pull-ups', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [2] })
  await api.post('/api/exercises').send({ name: 'Lock-offs', groupIds: [1] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: '', optional: false })
  for (const weekday of [1, 3, 5, 6]) await api.post('/api/plan').send({ weekday, exerciseId: 2, sets: '4', reps: '', notes: '', optional: false })
  render(<PlanPage />)

  const volume = within(await screen.findByRole('region', { name: 'Weekly volume' }))
  expect(await volume.findByText(/0 of 2 in the 8–12 zone/)).toBeInTheDocument()
  expect(volume.getByRole('group', { name: 'Triceps' })).toHaveTextContent('From Dips 16.')
  const back = within(volume.getByRole('group', { name: 'Back' }))
  expect(back.getByText('Add 4 sets of one of these:')).toBeInTheDocument()
  const [first, second] = back.getAllByRole('listitem')
  expect(first).toHaveTextContent('Lock-offsnew in the plan')
  expect(second).toHaveTextContent('Pull-upsalready planned')

  await userEvent.selectOptions(back.getByRole('combobox', { name: 'Day for Pull-ups' }), '4')
  await userEvent.click(back.getByRole('button', { name: 'Add Pull-ups' }))
  const thursday = within(await screen.findByRole('region', { name: 'Thursday' }))
  const added = within(await thursday.findByRole('group', { name: 'Pull-ups' }))
  expect(added.getByRole('textbox', { name: 'Sets' })).toHaveValue('4')
  expect(added.getByRole('textbox', { name: 'Reps' })).toHaveValue('4–8') // as planned on Monday
  expect(await volume.findByText(/1 of 2 in the 8–12 zone/)).toBeInTheDocument()
})

test('Weekly volume can count the sets of helping muscles as half, here and in the week', async () => {
  const api = startTestApi()
  for (const name of ['Chest', 'Triceps']) await api.post('/api/groups').send({ name })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1, 2], secondaryGroupIds: [2] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '5', reps: '8', notes: '', optional: false })
  render(<PlanPage />)

  const volume = within(await screen.findByRole('region', { name: 'Weekly volume' }))
  const triceps = await volume.findByRole('group', { name: 'Triceps' })
  expect(triceps).toHaveTextContent('5 / 8')
  const half = volume.getByRole('switch', { name: "Count a helping muscle's sets as half" })
  expect(half).not.toBeChecked()
  await userEvent.click(half)
  expect(half).toBeChecked()
  expect(volume.getByRole('group', { name: 'Triceps' })).toHaveTextContent('2.5 / 8')
  expect(volume.getByRole('group', { name: 'Triceps' })).toHaveTextContent('already planned · counts half')
  expect(volume.getByRole('group', { name: 'Chest' })).toHaveTextContent('5 / 8')
  await vi.waitFor(async () => expect((await api.get('/api/settings')).body.secondarySets).toBe('half'))
})

test('an exercise that counts half is added with the sets it takes, said with each when they differ', async () => {
  const api = startTestApi()
  for (const name of ['Chest', 'Triceps']) await api.post('/api/groups').send({ name })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1, 2], secondaryGroupIds: [2] })
  await api.post('/api/exercises').send({ name: 'Pushdowns', groupIds: [2] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '5', reps: '8', notes: '', optional: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 2, sets: '4', reps: '', notes: '', optional: false })
  await api.put('/api/settings').send({ secondarySets: 'half' })
  render(<PlanPage />)

  const triceps = within(await screen.findByRole('group', { name: 'Triceps' }))
  expect(triceps.getByText('6.5')).toBeInTheDocument() // 4 + 5 halves
  expect(triceps.getByText('Add one of these:')).toBeInTheDocument()
  expect(triceps.getAllByRole('listitem').map((item) => item.querySelector('div')?.textContent)).toEqual([
    'Pushdowns2 sets · already planned',
    'Dips3 sets · already planned · counts half',
  ])
  await userEvent.selectOptions(triceps.getByRole('combobox', { name: 'Day for Dips' }), '4')
  await userEvent.click(triceps.getByRole('button', { name: 'Add Dips' }))
  const thursday = within(await screen.findByRole('region', { name: 'Thursday' }))
  expect(within(await thursday.findByRole('group', { name: 'Dips' })).getByRole('textbox', { name: 'Sets' })).toHaveValue('3')
  expect(screen.queryByRole('group', { name: 'Triceps' })).not.toBeInTheDocument() // 8, in the zone
})

test('Weekly volume says so when the choice could not be saved, and counts as before', async () => {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Chest' })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1] })
  render(<PlanPage />)
  const half = await screen.findByRole('switch', { name: "Count a helping muscle's sets as half" })
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    init?.method === 'PUT' ? new Response(JSON.stringify({ error: 'Out of flour.' }), { status: 500 }) : toApi(url, init),
  )
  await userEvent.click(half)
  expect(await screen.findByText('Out of flour.')).toBeInTheDocument()
  expect(half).not.toBeChecked()
})

describe('plans over time', () => {
  test('starts a new plan as a copy of the last one, with a note; the old one keeps its entries', async () => {
    const api = await seed()
    await api.put('/api/plans/1').send({ startsOn: '2020-01-06' })
    render(<PlanPage />)
    const plans = await screen.findByRole('region', { name: 'Plans' })
    expect(within(plans).getByText('Since 6 Jan 2020')).toBeInTheDocument()

    await userEvent.click(within(plans).getByRole('button', { name: 'New plan' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'New plan note' }), 'Narrow push-ups for progression')
    await userEvent.click(screen.getByRole('button', { name: 'Start plan' }))

    // The card shows the new plan (a new card: looked up again each time).
    await vi.waitFor(() => expect(screen.getByRole('textbox', { name: 'Plan note' })).toHaveValue('Narrow push-ups for progression'))
    const newPlan = within(screen.getByRole('region', { name: 'Plans' }))
    expect(newPlan.getByRole('combobox', { name: 'Plan to show' })).toBeInTheDocument()
    expect(newPlan.getByText('Current')).toBeInTheDocument()
    const saved = (await api.get('/api/plans')).body
    expect(saved).toHaveLength(2)
    expect(saved[0].endsOn < saved[1].startsOn).toBe(true)

    const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
    await userEvent.click(within(pushUps).getByRole('button', { name: 'Remove' }))
    await vi.waitFor(async () => expect((await api.get(`/api/plan?plan=${saved[1].id}`)).body).toHaveLength(1))
    expect((await api.get('/api/plan?plan=1')).body).toHaveLength(2)
  })

  test('shows an ended plan as it was, without changing it', async () => {
    const api = await seed()
    await api.put('/api/plans/1').send({ startsOn: '2020-01-06', note: 'Base plan' })
    await api.post('/api/plans').send({ startsOn: '2020-02-03' })
    render(<PlanPage />)
    const plans = await screen.findByRole('region', { name: 'Plans' })
    const select = await within(plans).findByRole('combobox', {
      name: 'Plan to show',
    })

    await userEvent.selectOptions(select, '6 Jan 2020 – 2 Feb 2020 · Base plan')

    await vi.waitFor(() => expect(within(screen.getByRole('region', { name: 'Plans' })).getByText('Ended')).toBeInTheDocument())
    const ended = within(screen.getByRole('region', { name: 'Plans' }))
    expect(ended.getByText('Base plan')).toBeInTheDocument()
    expect(ended.queryByRole('button', { name: 'Delete plan' })).not.toBeInTheDocument()
    const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
    expect(within(pushUps).getByRole('textbox', { name: 'Sets' })).toBeDisabled()
    expect(within(pushUps).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Exercise to add' })).not.toBeInTheDocument()
  })

  test('a refused note goes back to what is saved', async () => {
    await seed()
    const toApi = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      init?.method === 'PUT' && url === '/api/plans/1' ? Response.json({ error: 'Not saved.' }, { status: 400 }) : toApi(url, init),
    )
    render(<PlanPage />)
    const note = await screen.findByRole('textbox', { name: 'Plan note' })

    await userEvent.type(note, 'Cut')
    await userEvent.tab()

    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.')
    await vi.waitFor(() => expect(note).toHaveValue(''))
  })

  test("a plan's note typed right after its new start leaves that as it is", async () => {
    const api = await seed()
    await api.put('/api/plans/1').send({ startsOn: '2020-01-06' }).expect(200)
    await api.post('/api/plans').send({ startsOn: '2020-02-03', note: 'New' }).expect(201)
    render(<PlanPage />)
    const saved = async () => (await api.get('/api/plans')).body[1]
    const start = await screen.findByLabelText('Starts on')
    await vi.waitFor(() => expect(start).toHaveValue('2020-02-03'))
    const release = holdRequest('GET', '/api/plans') // the plans are read again late (a slow connection)

    fireEvent.change(start, { target: { value: '2020-02-10' } })
    await vi.waitFor(async () => expect((await saved()).startsOn).toBe('2020-02-10'))
    await userEvent.type(screen.getByRole('textbox', { name: 'Plan note' }), '!')
    await userEvent.tab()

    await vi.waitFor(async () => expect(await saved()).toMatchObject({ note: 'New!', startsOn: '2020-02-10' }))
    release()
  })

  test('deletes the last plan: the one before applies again', async () => {
    const api = await seed()
    await api.put('/api/plans/1').send({ startsOn: '2020-01-06' })
    await api.post('/api/plans').send({ startsOn: '2020-02-03' })
    render(<PlanPage />)
    const plans = await screen.findByRole('region', { name: 'Plans' })

    await userEvent.click(await within(plans).findByRole('button', { name: 'Delete plan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await vi.waitFor(() => expect(screen.queryByRole('combobox', { name: 'Plan to show' })).not.toBeInTheDocument())
    expect((await api.get('/api/plans')).body).toEqual([{ id: 1, startsOn: '2020-01-06', endsOn: null, note: '' }])
  })

  test('shows why a start date is refused and puts it back', async () => {
    const api = await seed()
    await api.put('/api/plans/1').send({ startsOn: '2020-01-06' })
    await api.post('/api/plans').send({ startsOn: '2020-02-03' })
    render(<PlanPage />)
    const start = await screen.findByLabelText('Starts on')
    await vi.waitFor(() => expect(start).toHaveValue('2020-02-03'))

    await userEvent.clear(start)
    await userEvent.type(start, '2020-01-01')
    await userEvent.tab()

    expect(await screen.findByText('A plan starts after the one before it and before the one after it.')).toBeInTheDocument()
    await vi.waitFor(() => expect(start).toHaveValue('2020-02-03'))
  })
})

test('moves an exercise up and down within its day', async () => {
  const api = await seed()
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 2, sets: '3', reps: '8', notes: '', optional: false })
  render(<PlanPage />)
  const monday = await screen.findByRole('region', { name: 'Monday' })
  const names = () =>
    within(monday)
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label'))
  await within(monday).findByRole('group', { name: 'Dips' })
  expect(names()).toEqual(['Push-ups', 'Dips'])
  expect(within(monday).getByRole('button', { name: 'Move Push-ups up' })).toBeDisabled()
  expect(within(monday).getByRole('button', { name: 'Move Dips down' })).toBeDisabled()
  // Alone on its day: nothing to move.
  expect(within(screen.getByRole('region', { name: 'Wednesday' })).queryByRole('button', { name: /^Move/ })).not.toBeInTheDocument()

  await userEvent.click(within(monday).getByRole('button', { name: 'Move Dips up' }))

  expect(names()).toEqual(['Dips', 'Push-ups'])
  await vi.waitFor(async () => {
    const saved = (await api.get('/api/plan')).body.filter((e: { weekday: number }) => e.weekday === 1)
    expect(saved.map((e: { exerciseId: number }) => e.exerciseId)).toEqual([2, 1])
  })

  await userEvent.click(within(monday).getByRole('button', { name: 'Move Dips down' }))
  expect(names()).toEqual(['Push-ups', 'Dips'])
  await vi.waitFor(async () => {
    const saved = (await api.get('/api/plan')).body.filter((e: { weekday: number }) => e.weekday === 1)
    expect(saved.map((e: { exerciseId: number }) => e.exerciseId)).toEqual([1, 2])
  })
})

test('an entry of an exercise that counts as activity can take minutes in all; empty is sets × minutes per set again', async () => {
  const api = await seed()
  await api.put('/api/training-activities/2').send({ activityCode: null, minutesPerSet: 3 }) // dips: not counted
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
  const minutes = await within(pushUps).findByRole('textbox', { name: 'Minutes in all' })
  expect(minutes).toHaveValue('')
  expect(minutes).toHaveAttribute('placeholder', '4 × 3 min')
  expect(within(screen.getByRole('group', { name: 'Dips' })).queryByRole('textbox', { name: 'Minutes in all' })).not.toBeInTheDocument()

  await userEvent.type(minutes, '25,5')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/plan')).body[0]).toMatchObject({ sets: '4', minutes: 25.5 }))

  await userEvent.clear(minutes)
  await userEvent.type(minutes, '0')
  await userEvent.tab() // not a length: back to what was saved
  expect(minutes).toHaveValue('25.5') // (inputNumber: in the locale's way)

  await userEvent.clear(minutes)
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/plan')).body[0]).toMatchObject({ minutes: null }))
})

test('a change to an entry the server refuses says why and shows what is saved', async () => {
  await seed()
  const fetchToApi = globalThis.fetch
  const refused = 'Minutes are a number above 0 and up to 1,440, or none.' // as a server with a stricter rule says
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    init?.method === 'PUT' && url === '/api/plan/1' ? Response.json({ error: refused }, { status: 400 }) : fetchToApi(url, init),
  )
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
  const minutes = await within(pushUps).findByRole('textbox', { name: 'Minutes in all' })

  await userEvent.type(minutes, '25')
  await userEvent.tab()

  expect(await screen.findByRole('alert')).toHaveTextContent(refused)
  await vi.waitFor(() => expect(within(screen.getByRole('group', { name: 'Push-ups' })).getByRole('textbox', { name: 'Minutes in all' })).toHaveValue(''))
})

test('an entry changed elsewhere keeps that when another field of it is saved', async () => {
  const api = await seed()
  render(<PlanPage />)
  const pushUps = within(await screen.findByRole('group', { name: 'Push-ups' }))
  const { id, ...fields } = (await api.get('/api/plan')).body[0]
  await api.put(`/api/plan/${id}`).send({ ...fields, sets: '5' })
  act(() => notifySynced())
  await vi.waitFor(() => expect(pushUps.getByRole('textbox', { name: 'Sets' })).toHaveValue('5'))

  await userEvent.type(pushUps.getByRole('textbox', { name: 'Notes' }), ', slow')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/plan')).body[0]).toMatchObject({ sets: '5', notes: 'Alternate, slow' }))
})

test('a saved entry is not read again: the plan stays as shown', async () => {
  const api = await seed()
  const toApi = globalThis.fetch
  const reads: string[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET' && url.startsWith('/api/plan?')) reads.push(url)
    return toApi(url, init)
  })
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
  const read = reads.length

  const sets = within(pushUps).getByRole('textbox', { name: 'Sets' })
  await userEvent.clear(sets)
  await userEvent.type(sets, '5')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/plan')).body[0]).toMatchObject({ sets: '5' }))
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(reads.length).toBe(read)
})

test('a refused change to one entry keeps what is being typed in another', async () => {
  await seed()
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method !== 'PUT' || url !== '/api/plan/1') return toApi(url, init)
    await released
    return Response.json({ error: 'Not saved.' }, { status: 400 })
  })
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
  const sets = within(pushUps).getByRole('textbox', { name: 'Sets' })
  await userEvent.clear(sets)
  await userEvent.type(sets, '5')
  await userEvent.tab() // sent; the refusal comes later
  const dipsNotes = within(screen.getByRole('group', { name: 'Dips' })).getByRole('textbox', { name: 'Notes' })
  await userEvent.type(dipsNotes, 'Slow')

  release()
  expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.')
  expect(within(screen.getByRole('group', { name: 'Dips' })).getByRole('textbox', { name: 'Notes' })).toHaveValue('Slow')
  await vi.waitFor(() => expect(within(screen.getByRole('group', { name: 'Push-ups' })).getByRole('textbox', { name: 'Sets' })).toHaveValue('4'))
})

describe('holidays', () => {
  // Wednesday 23 December 2026: the usual plan 1 starts today (as a new database's does); a holiday from today.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 23, 12))
  })
  afterEach(() => vi.useRealTimers())

  const lanzarote = { startsOn: '2026-12-23', endsOn: '2027-01-03', note: 'Lanzarote' }
  const ski = { startsOn: '2026-03-02', endsOn: '2026-03-08', note: 'Ski' }

  /** The writes the page sends, as "PUT /api/plan/3" with their bodies. */
  function recordWrites() {
    const toApi = globalThis.fetch
    const sent: { request: string; body: unknown }[] = []
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') !== 'GET') sent.push({ request: `${init?.method} ${url}`, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return toApi(url, init)
    })
    return sent
  }

  test('the Holidays card lists them, the latest first, and marks the one on today as now', async () => {
    const api = await seed()
    await api.post('/api/holidays').send(ski)
    await api.post('/api/holidays').send(lanzarote)
    render(<PlanPage />)

    const holidays = within(await screen.findByRole('region', { name: 'Holidays' }))
    const [now, earlier] = await holidays.findAllByRole('listitem')
    expect(now).toHaveTextContent('23 Dec 2026 – 3 Jan 2027 · Lanzarote')
    expect(within(now).getByText('Now')).toBeInTheDocument()
    expect(earlier).toHaveTextContent('2 Mar 2026 – 8 Mar 2026 · Ski')
    expect(within(earlier).queryByText('Now')).not.toBeInTheDocument()
  })

  test("opens on the holiday of today: its week under a header naming it; the usual plan is a tap away, without the holiday's switch", async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    const pushUps = (await api.get(`/api/plan?plan=${id}`)).body.find((entry: { exerciseId: number }) => entry.exerciseId === 1)
    await api.delete(`/api/plan/${pushUps.id}`).set('X-Pumpernickel', '1') // no push-ups on holiday
    render(<PlanPage />)

    const holiday = await screen.findByRole('region', { name: 'Holiday' })
    expect(within(holiday).getByRole('heading', { name: 'Holiday 23 Dec 2026 – 3 Jan 2027' })).toBeInTheDocument()
    expect(within(holiday).getByText('Now')).toBeInTheDocument()
    expect(await within(await screen.findByRole('region', { name: 'Wednesday' })).findByRole('group', { name: 'Dips' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Monday' })).queryByRole('group', { name: 'Push-ups' })).not.toBeInTheDocument()

    await userEvent.click(within(screen.getByRole('region', { name: 'Plans' })).getByRole('button', { name: 'Show plan' }))

    expect(await within(await screen.findByRole('region', { name: 'Monday' })).findByRole('group', { name: 'Push-ups' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Holiday' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Dips' })).queryByRole('switch', { name: 'Done differently here' })).not.toBeInTheDocument()
  })

  test('a holiday on today with nothing in its week offers no starter plans, also when the plans answer last', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    for (const entry of (await api.get(`/api/plan?plan=${id}`)).body) await api.delete(`/api/plan/${entry.id}`).set('X-Pumpernickel', '1')
    const release = holdRequest('GET', '/api/plans')
    render(<PlanPage />)

    expect(await screen.findByRole('heading', { name: 'Holiday 23 Dec 2026 – 3 Jan 2027' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Monday' })).toBeInTheDocument() // its week (empty), read
    release()

    expect(await screen.findByRole('region', { name: 'Plans' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Holiday 23 Dec 2026 – 3 Jan 2027' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Start from a template' })).not.toBeInTheDocument()
  })

  test('New holiday sends its dates and note, from today for two weeks unless changed, and shows it', async () => {
    const api = await seed()
    render(<PlanPage />)
    const holidays = within(await screen.findByRole('region', { name: 'Holidays' }))

    await userEvent.click(holidays.getByRole('button', { name: 'New holiday' }))
    const sheet = within(screen.getByRole('alertdialog', { name: 'New holiday' }))
    expect(sheet.getByText(/^Starts as a copy of your plan of 23 Dec 2026:/)).toBeInTheDocument()
    expect(sheet.getByLabelText('New holiday starts on')).toHaveValue('2026-12-23')
    const endsOn = sheet.getByLabelText('New holiday ends on')
    expect(endsOn).toHaveValue('2027-01-05')
    await userEvent.clear(endsOn)
    await userEvent.type(endsOn, '2027-01-03')
    await userEvent.type(sheet.getByRole('textbox', { name: 'New holiday note' }), 'Lanzarote')
    await userEvent.click(sheet.getByRole('button', { name: 'Add holiday' }))

    const holiday = await screen.findByRole('region', { name: 'Holiday' })
    expect(within(holiday).getByRole('heading', { name: 'Holiday 23 Dec 2026 – 3 Jan 2027' })).toBeInTheDocument()
    expect((await api.get('/api/holidays')).body).toEqual([{ id: 2, ...lanzarote, apart: [], equipment: null }])
  })

  test("a new holiday's end follows its start until it is changed itself; a cleared start can be picked again", async () => {
    await seed()
    render(<PlanPage />)
    await userEvent.click(within(await screen.findByRole('region', { name: 'Holidays' })).getByRole('button', { name: 'New holiday' }))
    const sheet = within(screen.getByRole('alertdialog', { name: 'New holiday' }))
    const startsOn = sheet.getByLabelText('New holiday starts on')
    const endsOn = sheet.getByLabelText('New holiday ends on')

    await userEvent.clear(startsOn)
    await userEvent.type(startsOn, '2026-12-28')
    expect(startsOn).toHaveValue('2026-12-28')
    expect(endsOn).toHaveValue('2027-01-10')
    expect(sheet.getByRole('button', { name: 'Add holiday' })).toBeEnabled()

    await userEvent.clear(endsOn)
    await userEvent.type(endsOn, '2027-01-03')
    await userEvent.clear(startsOn)
    await userEvent.type(startsOn, '2026-12-27')
    expect(endsOn).toHaveValue('2027-01-03')
  })

  test('a holiday the server refuses says why', async () => {
    const api = await seed()
    await api.post('/api/holidays').send(lanzarote)
    render(<PlanPage />)
    const holidays = within(await screen.findByRole('region', { name: 'Holidays' }))

    await userEvent.click(holidays.getByRole('button', { name: 'New holiday' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add holiday' })) // from today: its days are Lanzarote's

    expect(await screen.findByRole('alert')).toHaveTextContent('It overlaps your holiday 2026-12-23 – 2027-01-03.')
  })

  test('its dates and note are saved as the whole holiday; Delete says what follows and the usual plan applies again', async () => {
    const api = await seed()
    await api.post('/api/holidays').send(lanzarote)
    render(<PlanPage />)
    const holiday = within(await screen.findByRole('region', { name: 'Holiday' }))

    const endsOn = holiday.getByLabelText('Holiday ends on')
    await userEvent.clear(endsOn)
    await userEvent.type(endsOn, '2027-01-01')
    await userEvent.tab()
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0]).toMatchObject({ ...lanzarote, endsOn: '2027-01-01' }))
    const note = holiday.getByRole('textbox', { name: 'Holiday note' })
    await userEvent.clear(note)
    await userEvent.type(note, 'Lanzarote, no gym')
    await userEvent.tab()
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0]).toMatchObject({ endsOn: '2027-01-01', note: 'Lanzarote, no gym' }))

    await userEvent.click(within(screen.getByRole('region', { name: 'Holiday' })).getByRole('button', { name: 'Delete holiday' }))
    const confirm = within(screen.getByRole('alertdialog', { name: 'Delete this holiday?' }))
    expect(confirm.getByText(/Its days follow your usual plan again, and its kept-apart sessions count as usual again\./)).toBeInTheDocument()
    await userEvent.click(confirm.getByRole('button', { name: 'Delete' }))

    await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Holiday' })).not.toBeInTheDocument())
    expect(screen.getByLabelText('Starts on')).toHaveValue('2026-12-23') // the usual plan's card, open again
    expect((await api.get('/api/holidays')).body).toEqual([])
  })

  test('a date typed is saved once, when it is finished: not each date its digits make on the way', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    const sent = recordWrites()
    render(<PlanPage />)
    const endsOn = within(await screen.findByRole('region', { name: 'Holiday' })).getByLabelText('Holiday ends on')

    // "20", "01", "2027" typed over 3 January, as a browser says what the field holds after each digit
    act(() => endsOn.focus())
    for (const value of ['2027-01-02', '2027-01-20', '0002-01-20', '0020-01-20', '0202-01-20', '2027-01-20']) {
      fireEvent.keyDown(endsOn, { key: value.at(-1) })
      fireEvent.change(endsOn, { target: { value } })
    }
    await userEvent.keyboard('{Enter}')

    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].endsOn).toBe('2027-01-20'))
    expect(sent).toEqual([{ request: `PUT /api/holidays/${id}`, body: { ...lanzarote, endsOn: '2027-01-20' } }])
  })

  test('a date left half typed goes back to what is saved', async () => {
    const api = await seed()
    await api.post('/api/holidays').send(lanzarote)
    const sent = recordWrites()
    render(<PlanPage />)
    const endsOn = within(await screen.findByRole('region', { name: 'Holiday' })).getByLabelText('Holiday ends on')

    act(() => endsOn.focus())
    fireEvent.keyDown(endsOn, { key: '2' })
    fireEvent.change(endsOn, { target: { value: '0002-01-20' } })
    await userEvent.tab()

    expect(endsOn).toHaveValue('2027-01-03')
    expect(sent).toEqual([])
  })

  test('a refused change of its dates goes back to what is saved', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    holdRequest('PUT', `/api/holidays/${id}`, () => Response.json({ error: 'Not saved.' }, { status: 400 }))()
    render(<PlanPage />)
    const endsOn = within(await screen.findByRole('region', { name: 'Holiday' })).getByLabelText('Holiday ends on')

    await userEvent.clear(endsOn)
    await userEvent.type(endsOn, '2027-01-01')
    await userEvent.tab()

    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.')
    await vi.waitFor(() => expect(endsOn).toHaveValue('2027-01-03'))
  })

  test('a refused note goes back to what is saved', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    holdRequest('PUT', `/api/holidays/${id}`, () => Response.json({ error: 'Not saved.' }, { status: 400 }))()
    render(<PlanPage />)
    const note = within(await screen.findByRole('region', { name: 'Holiday' })).getByRole('textbox', { name: 'Holiday note' })

    await userEvent.type(note, ', no gym')
    await userEvent.tab()

    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.')
    await vi.waitFor(() => expect(note).toHaveValue('Lanzarote'))
  })

  test('a tap on another holiday right after a note is typed shows that one', async () => {
    const api = await seed()
    await api.post('/api/holidays').send(lanzarote).expect(201)
    await api.post('/api/holidays').send(ski).expect(201)
    render(<PlanPage />)
    await userEvent.type(await screen.findByDisplayValue('Lanzarote'), '!')
    const release = holdRequest('PUT', /^\/api\/holidays\//)
    await userEvent.click(within(screen.getByRole('region', { name: 'Holidays' })).getByRole('button', { name: /Ski/ }))
    release()

    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body).toMatchObject([{ note: 'Ski' }, { note: 'Lanzarote!' }]))
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    expect(screen.getByRole('textbox', { name: 'Holiday note' })).toHaveValue('Ski')
  })

  test('a note typed, or equipment ticked, right after a new last day leaves that as it is', async () => {
    const api = await seed()
    await api.post('/api/holidays').send(lanzarote).expect(201)
    render(<PlanPage />)
    const card = within(await screen.findByRole('region', { name: 'Holiday' }))
    const saved = async () => (await api.get('/api/holidays')).body[0]
    const release = holdRequest('GET', '/api/holidays') // the holidays are read again late (a slow connection)

    fireEvent.change(card.getByLabelText('Holiday ends on'), { target: { value: '2027-01-06' } })
    await vi.waitFor(async () => expect((await saved()).endsOn).toBe('2027-01-06'))
    await userEvent.type(card.getByRole('textbox', { name: 'Holiday note' }), '!')
    await userEvent.tab()
    await vi.waitFor(async () => expect(await saved()).toMatchObject({ note: 'Lanzarote!', endsOn: '2027-01-06' }))

    await userEvent.click(await card.findByText('Equipment there: what you usually have'))
    await userEvent.click(card.getByRole('button', { name: 'Untick all' }))
    await vi.waitFor(async () => expect(await saved()).toMatchObject({ equipment: [], note: 'Lanzarote!', endsOn: '2027-01-06' }))
    release()
  })

  test('equipment ticked quickly is saved one after the other, so the last choice counts', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    render(<PlanPage />)
    const card = within(await screen.findByRole('region', { name: 'Holiday' }))
    await userEvent.click(await card.findByText('Equipment there: what you usually have'))
    // The first change is slow on its way: the server gets it only once released.
    const toApi = globalThis.fetch
    let release = () => {}
    let first = true
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT' && url === `/api/holidays/${id}` && first) {
        first = false
        await new Promise<void>((resolve) => (release = resolve))
      }
      return toApi(url, init)
    })

    await userEvent.click(card.getByRole('checkbox', { name: 'Barbell' }))
    await userEvent.click(card.getByRole('checkbox', { name: 'Bands' }))
    await new Promise((resolve) => setTimeout(resolve, 100))
    release()

    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].equipment).not.toContain('bands'))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect((await api.get('/api/holidays')).body[0].equipment).not.toContain('bands')
    expect(card.getByRole('checkbox', { name: 'Bands' })).not.toBeChecked()
  })

  test('Done differently here keeps the exercise apart (PUT) and no longer (DELETE) on all its entries; entry writes never send apart', async () => {
    const api = await seed()
    await api.post('/api/plan').send({ weekday: 6, exerciseId: 2, sets: '3', reps: '8–12', notes: '', optional: false }) // Dips on Saturday too
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    const sent = recordWrites()
    render(<PlanPage />)
    const dips = () => screen.getAllByRole('group', { name: 'Dips' }).map((group) => within(group))
    await screen.findByRole('region', { name: 'Holiday' })
    const [wednesday] = await vi.waitFor(() => {
      const groups = dips()
      expect(groups).toHaveLength(2)
      return groups
    })
    expect(wednesday.getByRole('switch', { name: 'Done differently here' })).not.toBeChecked()
    expect(wednesday.getByRole('switch', { name: 'Done differently here' })).toHaveAccessibleDescription(
      'Its sets aren’t “Last time” for your usual plan; the hint follows earlier holiday sessions.',
    )

    await userEvent.click(wednesday.getByRole('switch', { name: 'Done differently here' }))

    await vi.waitFor(() => expect(sent.map((write) => write.request)).toEqual([`PUT /api/holidays/${id}/apart/2`]))
    for (const entry of dips()) {
      expect(entry.getByRole('switch', { name: 'Done differently here' })).toBeChecked()
      expect(entry.getByText('kept apart')).toBeInTheDocument()
    }
    const keptApart = within(await within(screen.getByRole('region', { name: 'Holiday' })).findByRole('list', { name: 'Kept apart' }))
    expect(keptApart.getByRole('switch', { name: 'Dips' })).toBeChecked()

    const sets = dips()[1].getByRole('textbox', { name: 'Sets' })
    await userEvent.clear(sets)
    await userEvent.type(sets, '4')
    await userEvent.tab()
    await userEvent.click(dips()[0].getByRole('switch', { name: 'Done differently here' }))

    await vi.waitFor(() => expect(sent).toHaveLength(3))
    expect(sent[1].request).toMatch(/^PUT \/api\/plan\/\d+$/)
    expect(sent[1].body).toMatchObject({ sets: '4' })
    expect(sent[1].body).not.toHaveProperty('apart')
    expect(sent[2].request).toBe(`DELETE /api/holidays/${id}/apart/2`)
    await vi.waitFor(() => {
      for (const entry of dips()) expect(entry.getByRole('switch', { name: 'Done differently here' })).not.toBeChecked()
    })
    expect((await api.get('/api/holidays')).body[0].apart).toEqual([])
  })

  test('a keep-apart switch without a connection, or refused, says why and goes back', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    await api.put(`/api/holidays/${id}/apart/1`).set('X-Pumpernickel', '1')
    const toApi = globalThis.fetch
    let offline = false
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (offline) throw new TypeError('Failed to fetch') // nothing gets through, nor is read again
      return toApi(url, init)
    })
    render(<PlanPage />)
    const dips = within(await screen.findByRole('group', { name: 'Dips' }))
    const keptApart = within(screen.getByRole('list', { name: 'Kept apart' }))
    offline = true

    await userEvent.click(dips.getByRole('switch', { name: 'Done differently here' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("You're offline. This needs a connection.")
    await vi.waitFor(() => expect(dips.getByRole('switch', { name: 'Done differently here' })).not.toBeChecked())
    expect(keptApart.queryByRole('switch', { name: 'Dips' })).not.toBeInTheDocument()

    offline = false
    vi.stubGlobal('fetch', toApi)
    holdRequest('DELETE', `/api/holidays/${id}/apart/1`, () => Response.json({ error: 'Not saved.' }, { status: 400 }))()
    await userEvent.click(keptApart.getByRole('switch', { name: 'Push-ups' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.')
    await vi.waitFor(() => expect(keptApart.getByRole('switch', { name: 'Push-ups' })).toBeChecked())
  })

  test('two switches on their way: each shows as switched on its entries, in the list and the picker until the server has it', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    const release = holdRequest('PUT', `/api/holidays/${id}/apart/1`) // push-ups: slow
    render(<PlanPage />)
    const holiday = within(await screen.findByRole('region', { name: 'Holiday' }))
    const entrySwitch = async (name: string) => within(await screen.findByRole('group', { name })).getByRole('switch', { name: 'Done differently here' })
    const shownApart = async (name: string, apart: boolean) => {
      expect(await entrySwitch(name)).toHaveAttribute('aria-checked', String(apart))
      const listed = within(holiday.getByRole('list', { name: 'Kept apart' })).queryByRole('switch', { name })
      if (apart) expect(listed).toBeChecked()
      const offered = holiday.queryByRole('combobox', { name: 'Exercise to keep apart' })
      expect(offered ? within(offered).queryByRole('option', { name }) : null).toBe(apart ? null : expect.anything())
    }

    await userEvent.click(await entrySwitch('Push-ups'))
    await userEvent.click(await entrySwitch('Dips'))

    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([2])) // dips: there
    await new Promise((resolve) => setTimeout(resolve, 50)) // (the holidays read again after it)
    await shownApart('Push-ups', true)
    await shownApart('Dips', true)

    release()
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([1, 2]))
    await new Promise((resolve) => setTimeout(resolve, 50))
    await shownApart('Push-ups', true)
    await shownApart('Dips', true)
  })

  test('on, then off before the on is through: sent one after the other, so off it is, on the server, the entries and in the list alike', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    const release = holdRequest('PUT', `/api/holidays/${id}/apart/2`) // the on is slow
    const sent = recordWrites()
    render(<PlanPage />)
    await screen.findByRole('region', { name: 'Holiday' })
    const entrySwitch = async () => within(await screen.findByRole('group', { name: 'Dips' })).getByRole('switch', { name: 'Done differently here' })

    await userEvent.click(await entrySwitch())
    await userEvent.click(await entrySwitch())
    release()

    await vi.waitFor(() => expect(sent.map(({ request }) => request)).toEqual(['PUT', 'DELETE'].map((method) => `${method} /api/holidays/${id}/apart/2`)))
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([]))
    await vi.waitFor(async () => expect(await entrySwitch()).not.toBeChecked())
    expect(screen.queryByRole('list', { name: 'Kept apart' })).not.toBeInTheDocument()
  })

  /** What the Dips' switch shows, each time it changes, from now on. */
  async function watchDips() {
    const dips = within(await screen.findByRole('group', { name: 'Dips' })).getByRole('switch', { name: 'Done differently here' })
    const shown = [dips.getAttribute('aria-checked')]
    const observer = new MutationObserver(() => shown.at(-1) !== dips.getAttribute('aria-checked') && shown.push(dips.getAttribute('aria-checked')))
    observer.observe(dips, { attributes: true })
    onTestFinished(() => observer.disconnect())
    return { dips, shown }
  }

  test('a switch that is through stays as switched while the holidays read after it are the ones saved on the phone', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    render(<PlanPage />)
    const { dips, shown } = await watchDips()
    const toApi = globalThis.fetch
    const before = await (await toApi('/api/holidays')).json()
    let connected = false
    let read = 0
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url !== '/api/holidays' || connected) return toApi(url, init)
      read++
      return Response.json(before, { headers: { 'X-Served-From': 'cache' } }) // as sw.js does, the connection too slow
    })

    await userEvent.click(dips)
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([2]))
    await vi.waitFor(() => expect(read).toBeGreaterThan(0))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(shown).toEqual(['false', 'true'])

    // Once the server answers, what it says shows again: switched off elsewhere meanwhile.
    connected = true
    await api.delete(`/api/holidays/${id}/apart/2`).set('X-Pumpernickel', '1')
    act(() => notifySynced())
    await vi.waitFor(() => expect(shown).toEqual(['false', 'true', 'false']))
  })

  test('on, then off, the answer to the on slow and the holidays read the ones saved on the phone: it stays off', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    render(<PlanPage />)
    const { dips, shown } = await watchDips()
    const toApi = globalThis.fetch
    const before = await (await toApi('/api/holidays')).json()
    let answer = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url === '/api/holidays') return Response.json(before, { headers: { 'X-Served-From': 'cache' } })
      const response = await toApi(url, init)
      if (init?.method === 'PUT' && url === `/api/holidays/${id}/apart/2`) await answered // taken, its answer on the way
      return response
    })

    await userEvent.click(dips)
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([2]))
    await userEvent.click(dips)
    await new Promise((resolve) => setTimeout(resolve, 50))
    answer()
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([]))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(shown).toEqual(['false', 'true', 'false'])
  })

  test('a refused switch goes back to the one before it, not to what showed before that', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    render(<PlanPage />)
    const { dips, shown } = await watchDips()
    const release = holdRequest('GET', '/api/holidays') // read after the first switch: slow
    holdRequest('DELETE', `/api/holidays/${id}/apart/2`, () => Response.json({ error: 'Not saved.' }, { status: 400 }))()

    await userEvent.click(dips)
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([2]))
    await new Promise((resolve) => setTimeout(resolve, 50))
    await userEvent.click(dips)
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.')
    await vi.waitFor(() => expect(shown).toEqual(['false', 'true', 'false', 'true'])) // not read again yet
    release()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(shown).toEqual(['false', 'true', 'false', 'true'])
  })

  test('the kept-apart list switches one off, also an exercise no longer in the holiday (archived)', async () => {
    const api = await seed()
    await api.post('/api/exercises').send({ name: 'Weighted pull-ups', groupIds: [] }) // 3
    await api.put('/api/exercises/3').send({ name: 'Weighted pull-ups', groupIds: [], measure: 'reps', archived: true })
    const { id } = (await api.post('/api/holidays').send(lanzarote)).body
    for (const exerciseId of [2, 3]) await api.put(`/api/holidays/${id}/apart/${exerciseId}`).set('X-Pumpernickel', '1')
    const release = holdRequest('DELETE', `/api/holidays/${id}/apart/3`)
    render(<PlanPage />)
    const keptApart = within(await within(await screen.findByRole('region', { name: 'Holiday' })).findByRole('list', { name: 'Kept apart' }))
    const pullUps = await keptApart.findByRole('switch', { name: 'Weighted pull-ups' })
    expect(keptApart.getByRole('switch', { name: 'Dips' })).toBeChecked()

    await userEvent.click(pullUps)

    expect(pullUps).not.toBeChecked() // at once, while it is sent
    release()
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([2]))
    await vi.waitFor(() => expect(keptApart.queryByRole('switch', { name: 'Weighted pull-ups' })).not.toBeInTheDocument())
    expect(keptApart.getByRole('switch', { name: 'Dips' })).toBeChecked()
  })

  test('an ended holiday keeps its week as it was; its dates, note and what it keeps apart can still change', async () => {
    const api = await seed()
    const { id } = (await api.post('/api/holidays').send(ski)).body
    await api.put(`/api/holidays/${id}/apart/2`).set('X-Pumpernickel', '1')
    render(<PlanPage />)
    const holidays = within(await screen.findByRole('region', { name: 'Holidays' }))

    await userEvent.click(await holidays.findByRole('button', { name: /^2 Mar 2026 – 8 Mar 2026/ }))

    const holiday = within(await screen.findByRole('region', { name: 'Holiday' }))
    expect(holiday.getByRole('heading', { name: 'Holiday 2 Mar 2026 – 8 Mar 2026' })).toBeInTheDocument()
    expect(holiday.getByText('Ended')).toBeInTheDocument()
    expect(holiday.getByText('An earlier holiday: its week is kept as it was for the days it applied to.')).toBeInTheDocument()
    expect(holiday.queryByRole('button', { name: 'Delete holiday' })).not.toBeInTheDocument()
    // Its week as it was:
    const dips = within(await screen.findByRole('group', { name: 'Dips' }))
    expect(dips.getByRole('textbox', { name: 'Sets' })).toBeDisabled()
    expect(dips.getByRole('switch', { name: 'Done differently here' })).toBeDisabled()
    expect(dips.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Exercise to add' })).not.toBeInTheDocument()

    // Its dates (one picked wrong), note and what it keeps apart, still:
    const endsOn = holiday.getByLabelText('Holiday ends on')
    await userEvent.clear(endsOn)
    await userEvent.type(endsOn, '2026-03-09')
    await userEvent.tab()
    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0]).toMatchObject({ endsOn: '2026-03-09' }))
    expect(holiday.getByRole('textbox', { name: 'Holiday note' })).toHaveValue('Ski')
    expect(within(holiday.getByRole('list', { name: 'Kept apart' })).getByRole('switch', { name: 'Dips' })).toBeEnabled()
    const toKeepApart = holiday.getByRole('combobox', { name: 'Exercise to keep apart' })
    expect(
      within(toKeepApart)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Keep apart…', 'Push-ups']) // its week's, not apart yet
    await userEvent.selectOptions(toKeepApart, 'Push-ups')
    await userEvent.click(holiday.getByRole('button', { name: 'Keep apart' }))

    await vi.waitFor(async () => expect((await api.get('/api/holidays')).body[0].apart).toEqual([1, 2]))
    expect(await within(holiday.getByRole('list', { name: 'Kept apart' })).findByRole('switch', { name: 'Push-ups' })).toBeChecked()
  })
})
