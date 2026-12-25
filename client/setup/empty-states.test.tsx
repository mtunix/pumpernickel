// What a new install shows before there is a plan: the empty Plan, Exercises and Training, and their ways forward.
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { nextPlannedDay } from '../training/EmptyDay.tsx'
import { ExercisesPage } from '../training/exercises/ExercisesPage.tsx'
import { PlanPage } from '../training/plan/PlanPage.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { TrainingPage } from '../training/TrainingPage.tsx'
import type { Exercise, PlanEntry } from '../training/types.ts'
import { LibrarySheet } from './LibrarySheet.tsx'

const names = async (api: ReturnType<typeof startTestApi>, url: string) => (await api.get(url)).body.map((row: { name: string }) => row.name)

describe('Plan', () => {
  test('an empty plan offers the starter plans instead of seven empty days; one fills the week', async () => {
    const api = startTestApi()
    render(<PlanPage />)

    const starter = await screen.findByRole('region', { name: 'Start from a template' })
    expect(screen.queryByRole('region', { name: 'Monday' })).not.toBeInTheDocument()
    expect(await within(starter).findByRole('button', { name: /Add exercises first/ })).toBeInTheDocument()
    const use = within(starter).getByRole('button', { name: 'Use this plan' })
    expect(use).toBeDisabled()

    await userEvent.click(within(starter).getByRole('radio', { name: /^Full body/ }))
    // The picked one shows its week.
    expect(within(starter).getByRole('list', { name: 'Full body week' })).toHaveTextContent('MonFull body A: Back squat, Bench press')
    await userEvent.click(use)

    const monday = await screen.findByRole('region', { name: 'Monday' })
    expect(await within(monday).findByRole('group', { name: 'Back squat' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Start from a template' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Tuesday' })).getByText('Rest day')).toBeInTheDocument()
    expect(await names(api, '/api/groups')).toHaveLength(12)
  })

  test('with exercises but no entries, the days show under the starter plans', async () => {
    const api = startTestApi()
    await api.post('/api/exercises').send({ name: 'Push-up', groupIds: [] })
    render(<PlanPage />)

    expect(await screen.findByRole('region', { name: 'Monday' })).toBeInTheDocument()
    const starter = screen.getByRole('region', { name: 'Start from a template' })
    expect(within(starter).queryByRole('button', { name: /Add exercises first/ })).not.toBeInTheDocument()
  })

  test('"Build my own" adds only the muscle groups', async () => {
    const api = startTestApi()
    render(<PlanPage />)
    const starter = await screen.findByRole('region', { name: 'Start from a template' })
    await userEvent.click(within(starter).getByRole('radio', { name: /^Build my own/ }))
    await userEvent.click(within(starter).getByRole('button', { name: 'Add the muscle groups' }))

    await waitFor(async () => expect(await names(api, '/api/groups')).toHaveLength(12))
    expect((await api.get('/api/exercises')).body).toEqual([])
  })

  test('"Add exercises first" opens Exercises', async () => {
    startTestApi()
    render(<PlanPage />)
    await userEvent.click(await screen.findByRole('button', { name: /Add exercises first/ }))
    expect(window.location.pathname).toBe('/more/exercises')
  })
})

describe('Exercises', () => {
  test('the long explanation is folded away; no groups offers the standard ones', async () => {
    const api = startTestApi()
    render(<ExercisesPage />)

    expect(await screen.findByText(/^No exercises yet/)).toBeInTheDocument()
    expect(screen.getByText('How exercises work')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add the 12 standard groups' }))

    const groups = await screen.findAllByRole('textbox', { name: 'Muscle group name' })
    expect(groups).toHaveLength(12)
    expect(groups[0]).toHaveValue('Chest')
    expect(screen.queryByRole('button', { name: 'Add the 12 standard groups' })).not.toBeInTheDocument()
    expect(await names(api, '/api/groups')).toContain('Rotator cuff')
  })

  test('adds exercises from the library, found by group and name; one you have shows as added', async () => {
    const api = startTestApi()
    await api.post('/api/exercises').send({ name: 'plank', groupIds: [] })
    render(<ExercisesPage />)
    await screen.findByRole('group', { name: 'plank' })

    await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add from library' })
    await waitFor(() => expect(within(sheet).getByRole('searchbox', { name: 'Find an exercise' })).toHaveFocus())

    await userEvent.click(within(sheet).getByRole('button', { name: 'Core' }))
    expect(within(sheet).getByRole('button', { name: 'Core' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(sheet).getByRole('button', { name: 'Plank, added' })).toBeDisabled() // same name, other case
    expect(within(sheet).queryByRole('button', { name: 'Add Bench press' })).not.toBeInTheDocument()

    await userEvent.type(within(sheet).getByRole('searchbox', { name: 'Find an exercise' }), 'side')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add Side plank' }))
    expect(await within(sheet).findByRole('button', { name: 'Side plank, added' })).toBeDisabled()

    // The sheet stays open for more; the page shows the new one with its group.
    const sidePlank = await screen.findByRole('group', { name: 'Side plank', hidden: true })
    expect(within(sidePlank).getByRole('checkbox', { name: 'Core', hidden: true })).toBeChecked()
    expect(await names(api, '/api/exercises')).toEqual(['plank', 'Side plank'])
  })
})

describe('Add from library', () => {
  test('one you added and renamed shows as added', async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ exercises: ['side-plank'] })
    const [added] = (await api.get('/api/exercises')).body
    await api.put(`/api/exercises/${added.id}`).send({ ...added, name: 'Side hold' })
    render(<ExercisesPage />)
    await screen.findByRole('group', { name: 'Side hold' })

    await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add from library' })
    await userEvent.type(within(sheet).getByRole('searchbox', { name: 'Find an exercise' }), 'side plank')
    expect(within(sheet).getByRole('button', { name: 'Side plank, added' })).toBeDisabled()
  })
})

test('Add from library, closed, gives the focus back to its button; opened from the empty list of extras, to Add an extra', async () => {
  startTestApi()
  const page = render(<ExercisesPage />)
  const library = await screen.findByRole('button', { name: 'Add from library' })
  await userEvent.click(library)
  await screen.findByRole('dialog')
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(library).toHaveFocus())
  page.unmount()

  render(<TrainingPage today="2026-12-07" />)
  const add = await screen.findByRole('button', { name: 'Add an extra' })
  await userEvent.click(add)
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Add from library' }))
  await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName(/library/))
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(add).toHaveFocus())
})

test('Add from library says which exercises count per side', async () => {
  startTestApi()
  render(<ExercisesPage />)
  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  const sheet = await screen.findByRole('dialog', { name: 'Add from library' })
  expect(within(sheet).getByRole('button', { name: 'Add Split squat' })).toHaveTextContent('Quads, Glutes · per side')
  expect(within(sheet).getByRole('button', { name: 'Add Back squat' })).not.toHaveTextContent('per side')
})

test('Add from library: one that looks like yours is linked to it, or added anyway', async () => {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [] })
  await api.post('/api/exercises').send({ name: 'Military press', groupIds: [] })
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Dips' })

  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  const sheet = await screen.findByRole('dialog', { name: 'Add from library' })
  const search = within(sheet).getByRole('searchbox', { name: 'Find an exercise' })
  await userEvent.type(search, 'military') // one of its other names
  expect(within(sheet).getByText('You have it as Military press')).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Add Overhead press anyway' }))
  expect(await within(sheet).findByRole('button', { name: 'Overhead press, added' })).toBeDisabled()

  await userEvent.clear(search)
  await userEvent.type(search, 'chest dip')
  await userEvent.click(within(sheet).getByRole('button', { name: 'Link Dips to Dip' }))
  expect(await within(sheet).findByRole('button', { name: 'Dip, added' })).toBeDisabled()

  await waitFor(async () =>
    expect((await api.get('/api/exercises')).body.map((e: { name: string; libraryId: string | null }) => [e.name, e.libraryId])).toEqual([
      ['Dips', 'dip'],
      ['Military press', null],
      ['Overhead press', 'overhead-press'],
    ]),
  )
})

test('Add from library: of several that look like one, it names one not archived, the oldest', async () => {
  const api = startTestApi()
  for (const name of ['OHP', 'Military press', 'Barbell shoulder press']) await api.post('/api/exercises').send({ name, groupIds: [] })
  const [first] = (await api.get('/api/exercises')).body
  await api.put('/api/exercises/1').send({ ...first, archived: true })
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Military press' })
  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  const sheet = await screen.findByRole('dialog', { name: 'Add from library' })
  expect(within(sheet).getByText('You have it as Military press')).toBeInTheDocument()
})

test('Add from library: an add or a link the server refuses is not shown as added', async () => {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [] })
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Dips' })
  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  const sheet = await screen.findByRole('dialog', { name: 'Add from library' })

  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    (init?.method ?? 'GET') === 'GET' ? toApi(url, init) : new Response(JSON.stringify({ error: `No ${init?.method}` }), { status: 500 }),
  )
  await userEvent.click(within(sheet).getByRole('button', { name: 'Add Plank' }))
  expect(await within(sheet).findByText('No POST')).toBeInTheDocument()
  expect(within(sheet).getByRole('button', { name: 'Add Plank' })).toBeEnabled()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Link Dips to Dip' }))
  expect(await within(sheet).findByText('No PUT')).toBeInTheDocument()
  expect(within(sheet).getByRole('button', { name: 'Link Dips to Dip' })).toBeInTheDocument()
})

test('Add from library: a name you gave to another library exercise does not count as having that one', async () => {
  const api = startTestApi()
  await api.post('/api/setup/starter').send({ exercises: ['dumbbell-bench-press'] })
  const [dumbbells] = (await api.get('/api/exercises')).body
  await api.put('/api/exercises/1').send({ ...dumbbells, name: 'Bench press' })
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Bench press' })
  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  const sheet = await screen.findByRole('dialog', { name: 'Add from library' })
  expect(within(sheet).getByRole('button', { name: 'Dumbbell bench press, added' })).toBeDisabled()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Add Bench press' }))
  await waitFor(async () => expect(await names(api, '/api/exercises')).toEqual(['Bench press', 'Barbell bench press']))
})

test('Add from library does nothing with your exercises while it is closed', () => {
  let reads = 0
  const have = new Proxy<Exercise[]>([], { get: (list, key) => (reads++, Reflect.get(list, key)) })
  render(<LibrarySheet open={false} onOpenChange={() => {}} have={have} onAdded={() => {}} />)
  expect(reads).toBe(0)
})

describe('Training', () => {
  test('no plan at all: "No plan yet" with the way to a starter plan or your own', async () => {
    startTestApi()
    render(<TrainingPage today="2026-12-16" />)

    const card = await screen.findByRole('region', { name: 'No plan yet' })
    expect(screen.queryByText('Nothing planned.')).not.toBeInTheDocument()
    // No exercises yet: building your own starts with them.
    await userEvent.click(within(card).getByRole('button', { name: 'Build your own' }))
    expect(window.location.pathname).toBe('/more/exercises')
    await userEvent.click(within(card).getByRole('button', { name: 'Pick a starter plan' }))
    expect(window.location.pathname).toBe('/more/plan')
  })

  test('a day without entries in a plan that has some is a rest day, with the next planned day', async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ template: 'full-body' })
    render(<TrainingPage today="2026-12-15" />) // a Tuesday

    expect(await screen.findByText('Rest day')).toBeInTheDocument()
    expect(screen.getByText('Next: Wednesday, Romanian deadlift, Overhead press +3')).toBeInTheDocument()
  })

  test("a rest day on a holiday names the next day of the holiday's week; a holiday with nothing in it plans nothing", async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ template: 'full-body' }) // Monday, Wednesday, Friday
    const { id } = (await api.post('/api/holidays').send({ startsOn: '2026-12-14', endsOn: '2026-12-20', note: '' })).body
    const entries = (await api.get(`/api/plan?plan=${id}`)).body as { id: number; weekday: number }[]
    for (const entry of entries.filter((e) => e.weekday !== 5)) await api.delete(`/api/plan/${entry.id}`).set('X-Pumpernickel', '1') // only Friday's
    render(<TrainingPage today="2026-12-15" />) // the Tuesday

    expect(await screen.findByText('Rest day')).toBeInTheDocument()
    expect(await screen.findByText(/^Next: Friday, /)).toBeInTheDocument()

    for (const entry of entries.filter((e) => e.weekday === 5)) await api.delete(`/api/plan/${entry.id}`).set('X-Pumpernickel', '1')
    await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(await screen.findByText('Nothing planned.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'No plan yet' })).not.toBeInTheDocument()
  })

  test('with no exercises at all, the extras picker offers the library', async () => {
    const api = startTestApi()
    render(<TrainingPage today="2026-12-16" />)
    await screen.findByRole('region', { name: 'No plan yet' })

    await userEvent.click(screen.getByRole('button', { name: 'Add an extra' }))
    const extras = await screen.findByRole('dialog', { name: 'Add an extra' })
    expect(within(extras).getByText('No exercises yet. Add common ones from the library first.')).toBeInTheDocument()
    await userEvent.click(within(extras).getByRole('button', { name: 'Add from library' }))

    const library = await screen.findByRole('dialog', { name: 'Add from library' })
    await userEvent.click(within(library).getByRole('button', { name: 'Add Push-up' }))
    await waitFor(async () => expect(await names(api, '/api/exercises')).toEqual(['Push-up']))
    await userEvent.keyboard('{Escape}')

    // Now the picker has it.
    await userEvent.click(screen.getByRole('button', { name: 'Add an extra' }))
    const again = await screen.findByRole('dialog', { name: 'Add an extra' })
    expect(within(again).getByRole('button', { name: 'Push-up' })).toBeInTheDocument()
  })
})

test('the next planned day wraps around the week', () => {
  const entry = (id: number, weekday: number) => ({ id, weekday, exerciseId: id, sets: '3', reps: '8', notes: '', optional: false }) as PlanEntry
  const plan = [entry(1, 1), entry(2, 4), entry(3, 4)]
  expect(nextPlannedDay(plan, 2)).toEqual({ weekday: 4, entries: [plan[1], plan[2]] })
  expect(nextPlannedDay(plan, 5)).toEqual({ weekday: 1, entries: [plan[0]] })
  expect(nextPlannedDay([], 3)).toBeUndefined()
})
