// What there is on a holiday and the swaps in its week, on the Plan page.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { PlanPage } from './PlanPage.tsx'
import { startTestApi } from '../../testing/test-api.ts'
import { swapsFor } from '../../../shared/training/swaps.ts'

vi.mock(import('../../../shared/training/swaps.ts'), async (original) => {
  const real = await original()
  return { ...real, swapsFor: vi.fn(real.swapsFor) } // the real one, its calls counted
})

const dates = { startsOn: '2027-02-10', endsOn: '2027-02-18', note: 'By the sea' }
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-10T12:00:00') }))
afterEach(() => void vi.useRealTimers())

/** Military press (a barbell) on Mondays and Fridays, push-ups on Mondays, Towel rows (not said) on Fridays; Pike push-ups are yours too. */
async function seed(equipment: string[] | null = null) {
  const api = startTestApi()
  for (const name of ['Shoulders', 'Chest', 'Back & lats']) await api.post('/api/groups').send({ name }).expect(201)
  const exercises = [
    ['Military press', 1, ['barbell']],
    ['Push-ups', 2, []],
    ['Towel rows', 3, null],
    ['Pike push-ups', 1, []],
  ] as const
  for (const [name, group, equipment] of exercises)
    await api
      .post('/api/exercises')
      .send({ name, groupIds: [group], equipment })
      .expect(201)
  for (const [weekday, exerciseId] of [
    [1, 1],
    [1, 2],
    [5, 1],
    [5, 3],
  ])
    await api.post('/api/plan').send({ weekday, exerciseId, sets: '4', reps: '6–8', notes: 'Slow', optional: false }).expect(201)
  const { id } = (
    await api
      .post('/api/holidays')
      .send({ ...dates, equipment })
      .expect(201)
  ).body
  const week = async () =>
    ((await api.get(`/api/plan?plan=${id}`).expect(200)).body as { weekday: number; exerciseId: number }[]).map(({ weekday, exerciseId }) => [
      weekday,
      exerciseId,
    ])
  const kit = async () => (await api.get('/api/holidays')).body[0].equipment
  return { api, week, kit }
}
const card = async () => within(await screen.findByRole('region', { name: 'Holiday' }))
const missing = async (n: string) => within((await card()).getByRole('list', { name: n }))

test('as usual until something is unticked; then its own, saved with the dates and note as they are, and back', async () => {
  const { api, kit } = await seed()
  await api
    .put('/api/settings')
    .send({ equipment: ['barbell', 'bands', 'pull-up-bar'] })
    .expect(200)
  render(<PlanPage />)
  await userEvent.click(await (await card()).findByText('Equipment there: what you usually have'))
  const chips = within((await card()).getByRole('group', { name: 'Equipment there' }))
  expect(chips.getAllByRole('checkbox', { checked: true })).toHaveLength(3)
  expect((await card()).queryByRole('list', { name: /work there/ })).not.toBeInTheDocument()

  await userEvent.click(chips.getByRole('checkbox', { name: 'Barbell' }))
  await userEvent.click(chips.getByRole('checkbox', { name: 'Hangboard' }))
  expect((await card()).getByText('Equipment there: Pull-up bar, Bands, Hangboard')).toBeInTheDocument()
  await waitFor(async () => expect(await kit()).toEqual(['pull-up-bar', 'bands', 'hangboard']))
  expect((await api.get('/api/holidays')).body[0]).toMatchObject(dates)

  await userEvent.click((await card()).getByRole('button', { name: 'As usual' }))
  await waitFor(async () => expect(await kit()).toBeNull())
})

test('the entries that need something else are listed with the best swap; each is swapped by itself, with its sets and reps', async () => {
  const { api, week } = await seed(['bands', 'pull-up-bar', 'hangboard'])
  render(<PlanPage />)
  const list = await waitFor(() => missing('2 exercises don’t work there'))
  const [monday, friday] = list.getAllByRole('listitem')
  expect(monday).toHaveTextContent('Monday · Military press')
  expect(monday).toHaveTextContent('Missing: Barbell')
  expect(monday).toHaveTextContent('Instead: Pike push-ups')
  expect(friday).toHaveTextContent('Friday · Military press')
  expect((await card()).getByText('Not said what they need: Towel rows. Fill it in on Exercises.')).toBeInTheDocument()

  await userEvent.click(list.getByRole('button', { name: 'Swap Military press on Monday' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Swap Military press' }))
  expect(await week()).toEqual([
    [1, 1],
    [1, 2],
    [5, 1],
    [5, 3],
  ]) // nothing before a pick
  expect(sheet.queryByText(/minutes in all/)).not.toBeInTheDocument() // it has none
  await userEvent.click(sheet.getByRole('button', { name: /^Pike push-ups/ }))

  await missing('1 exercise doesn’t work there')
  const entry = within(within(screen.getByRole('region', { name: 'Monday' })).getByRole('group', { name: 'Pike push-ups' }))
  await waitFor(async () =>
    expect(await week()).toEqual([
      [1, 4],
      [1, 2],
      [5, 1],
      [5, 3],
    ]),
  )
  // Its fields go on from the entry as it is now: a change of the reps doesn't bring the old exercise back.
  await userEvent.type(entry.getByRole('textbox', { name: 'Reps' }), '0')
  await userEvent.tab()
  const plan = async () => (await api.get('/api/plan?plan=2')).body[0]
  await waitFor(async () => expect(await plan()).toMatchObject({ exerciseId: 4, sets: '4', reps: '6–80', notes: 'Slow' }))
  expect((await api.get('/api/plan?plan=1')).body[0]).toMatchObject({ exerciseId: 1 }) // the usual plan stays
})

test('the focus goes back to Swap when the sheet closes; after a pick to the next one, after the last to the equipment', async () => {
  await seed(['bands', 'pull-up-bar', 'hangboard'])
  render(<PlanPage />)
  const swap = (weekday: string) => screen.findByRole('button', { name: `Swap Military press on ${weekday}` })
  await userEvent.click(await swap('Monday'))
  await userEvent.keyboard('{Escape}')
  await waitFor(async () => expect(await swap('Monday')).toHaveFocus())
  for (const [weekday, next] of [
    ['Monday', () => swap('Friday')],
    ['Friday', async () => (await card()).getByText('Equipment there: Pull-up bar, Bands, Hangboard')],
  ] as const) {
    await userEvent.click(await swap(weekday))
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Swap Military press' })).getByRole('button', { name: /^Pike push-ups/ }))
    await waitFor(() => expect(screen.queryByRole('button', { name: `Swap Military press on ${weekday}` })).not.toBeInTheDocument())
    await waitFor(async () => expect(await next()).toHaveFocus())
  }
})

test('its minutes in all go with the old exercise; its reps too when the new one counts seconds, which the sheet says', async () => {
  const { api } = await seed([])
  const { body: handstand } = await api
    .post('/api/exercises')
    .send({ name: 'Wall handstand', groupIds: [1], equipment: [] })
    .expect(201)
  await api
    .put(`/api/exercises/${handstand.id}`)
    .send({ ...handstand, measure: 'seconds' })
    .expect(200)
  const entries = async () => (await api.get('/api/plan?plan=2')).body
  for (const { id, ...entry } of await entries())
    await api
      .put(`/api/plan/${id}`)
      .send({ ...entry, minutes: 40 })
      .expect(200)
  render(<PlanPage />)
  for (const [weekday, to] of [
    ['Monday', /^Pike push-ups/],
    ['Friday', /^Wall handstand/],
  ] as const) {
    const list = await waitFor(async () => within((await card()).getByRole('list', { name: /work there/ })))
    await userEvent.click(list.getByRole('button', { name: `Swap Military press on ${weekday}` }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Swap Military press' }))
    expect(sheet.getByText(/Its 40 minutes in all go with it: the new one counts its own\./)).toBeInTheDocument()
    const cleared = 'Counts seconds: the reps are cleared'
    expect(sheet.getByRole('button', { name: /^Wall handstand/ })).toHaveTextContent(cleared)
    expect(sheet.getByRole('button', { name: /^Pike push-ups/ })).not.toHaveTextContent(cleared)
    await userEvent.click(sheet.getByRole('button', { name: to }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  }
  const stays = { sets: '4', notes: 'Slow', minutes: null }
  await waitFor(async () => {
    const week = await entries()
    expect(week[0]).toMatchObject({ exerciseId: 4, ...stays, reps: '6–8' })
    expect(week[2]).toMatchObject({ exerciseId: 5, ...stays, reps: '' })
  })
  expect((await entries())[1]).toMatchObject({ exerciseId: 2, minutes: 40 }) // not swapped
})

test('the swaps are worked out once for what is there, not with every change of the page', async () => {
  await seed(['bands'])
  const page = render(<PlanPage />)
  const list = await waitFor(() => missing('2 exercises don’t work there'))
  await userEvent.click(list.getByRole('button', { name: 'Swap Military press on Monday' }))
  await screen.findByRole('dialog', { name: 'Swap Military press' })
  const calls = vi.mocked(swapsFor).mock.calls.length
  page.rerender(<PlanPage />)
  expect(vi.mocked(swapsFor)).toHaveBeenCalledTimes(calls)
})

test('one of the library is added to yours and takes the entry’s place at once', async () => {
  const { api } = await seed(['bands'])
  render(<PlanPage />)
  const list = await waitFor(() => missing('2 exercises don’t work there'))
  await userEvent.click(list.getByRole('button', { name: 'Swap Military press on Friday' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Swap Military press' }))
  await userEvent.click(sheet.getByRole('button', { name: /^Band overhead press/ }))
  expect(await within(await screen.findByRole('region', { name: 'Friday' })).findByRole('group', { name: 'Band overhead press' })).toBeInTheDocument()
  await waitFor(async () => expect((await api.get('/api/exercises')).body.at(-1)).toMatchObject({ name: 'Band overhead press', equipment: ['bands'] }))
})

test('swapped right after its reps are typed: the swap does not overtake them, though they are slower on their way', async () => {
  const { api } = await seed(['bands'])
  render(<PlanPage />)
  const list = await waitFor(() => missing('2 exercises don’t work there'))
  const toApi = globalThis.fetch
  let arrive: (() => void) | undefined
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT' && !arrive) await new Promise<void>((resolve) => (arrive = resolve))
    return toApi(url, init)
  })
  const press = within(within(screen.getByRole('region', { name: 'Monday' })).getByRole('group', { name: 'Military press' }))
  await userEvent.clear(press.getByRole('textbox', { name: 'Reps' }))
  await userEvent.type(press.getByRole('textbox', { name: 'Reps' }), '10')
  await userEvent.click(list.getByRole('button', { name: 'Swap Military press on Monday' }))
  await userEvent.click(await screen.findByRole('button', { name: /^Pike push-ups/ }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  arrive!()
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect((await api.get('/api/plan?plan=2')).body[0]).toMatchObject({ exerciseId: 4, reps: '10' })
})

test('a refused swap says why and the entry is as it was', async () => {
  const { week } = await seed(['bands'])
  render(<PlanPage />)
  const list = await waitFor(() => missing('2 exercises don’t work there'))
  await userEvent.click(list.getByRole('button', { name: 'Swap Military press on Monday' }))
  const answered = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    init?.method === 'PUT' ? Response.json({ error: 'No.' }, { status: 400 }) : answered(url, init),
  )
  await userEvent.click(await screen.findByRole('button', { name: /^Pike push-ups/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No.')
  await missing('2 exercises don’t work there')
  expect((await week())[0]).toEqual([1, 1])
})

test('with nothing missing it says so; a holiday that has ended has neither', async () => {
  const { api } = await seed(['barbell'])
  const page = render(<PlanPage />)
  expect(await screen.findByText('Everything in its week works with it.')).toBeInTheDocument()
  page.unmount()
  await api.put('/api/holidays/2').send({ startsOn: '2026-12-01', endsOn: '2026-12-02' }).expect(200)
  render(<PlanPage />)
  await userEvent.click(await screen.findByRole('button', { name: /1 Dec 2026/ }))
  expect(await screen.findByRole('region', { name: 'Holiday' })).toBeInTheDocument()
  await screen.findByRole('region', { name: 'Monday' })
  expect(screen.queryByText(/^Equipment there/)).not.toBeInTheDocument()
})
