// What your exercises need and what you have, on More → Exercises.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ExercisesPage } from './ExercisesPage.tsx'
import { startTestApi } from '../../testing/test-api.ts'

/** Dips (linked, from before exercises said what they need), Rows and Wall sits, both your own. */
async function seed() {
  const api = startTestApi()
  for (const name of ['Dips', 'Rows', 'Wall sits']) await api.post('/api/exercises').send({ name, groupIds: [] }).expect(201)
  await api.put('/api/exercises/1/library').send({ libraryId: 'dip' }).expect(200)
  await api.put('/api/exercises/1').send({ name: 'Dips', groupIds: [], measure: 'reps', archived: false, equipment: null }).expect(200)
  const saved = async (index: number) => (await api.get('/api/exercises')).body[index].equipment
  return { api, saved }
}

test('an exercise says what it needs, as you said or as its library exercise does, and is changed by tapping', async () => {
  const { saved } = await seed()
  render(<ExercisesPage />)
  const dips = within(await screen.findByRole('group', { name: 'Dips' }))
  await userEvent.click(dips.getByText('Equipment: Dip bars'))
  const needs = within(dips.getByRole('group', { name: 'What Dips needs' }))
  expect(needs.getByRole('checkbox', { name: 'Dip bars' })).toBeChecked()

  await userEvent.click(needs.getByRole('checkbox', { name: 'Added weight' }))
  expect(dips.getByText('Equipment: Added weight, Dip bars')).toBeInTheDocument()
  await waitFor(async () => expect(await saved(0)).toEqual(['added-weight', 'dip-bars']))
  await userEvent.click(needs.getByRole('checkbox', { name: 'None needed' }))
  expect(dips.getByText('Equipment: none')).toBeInTheDocument()
  expect(needs.getByRole('checkbox', { name: 'Dip bars' })).not.toBeChecked()
  await waitFor(async () => expect(await saved(0)).toEqual([]))
})

/** A slow connection: the first change waits until released before it reaches the server, later ones don't. */
function holdFirstChange() {
  const online = globalThis.fetch
  let release = () => {}
  let held = false
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT' && !held) {
      held = true
      await new Promise<void>((resolve) => (release = resolve))
    }
    return online(url, init)
  })
  return () => release()
}

test('two quick taps are both saved, though the first is slower on its way', async () => {
  const { saved } = await seed()
  render(<ExercisesPage />)
  const dips = within(await screen.findByRole('group', { name: 'Dips' }))
  await userEvent.click(dips.getByText('Equipment: Dip bars'))
  const needs = within(dips.getByRole('group', { name: 'What Dips needs' }))
  const release = holdFirstChange()
  await userEvent.click(needs.getByRole('checkbox', { name: 'Added weight' }))
  await userEvent.click(needs.getByRole('checkbox', { name: 'Bands' }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 100))) // (time for the second to overtake it)
  release()
  await waitFor(async () => expect(await saved(0)).toHaveLength(3))
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(await saved(0)).toEqual(expect.arrayContaining(['added-weight', 'bands', 'dip-bars']))
})

test('those that don’t say are listed together to fill in; one filled in stays in the list until it is closed', async () => {
  const { saved } = await seed()
  render(<ExercisesPage />)
  const summary = await screen.findByText('2 of yours don’t say what equipment they need')
  await userEvent.click(summary)
  const rows = within(screen.getByRole('listitem', { name: 'Rows' }))
  await userEvent.click(rows.getByRole('checkbox', { name: 'Barbell' }))
  expect(screen.getByText('1 of yours doesn’t say what equipment it needs')).toBeInTheDocument()
  await userEvent.click(rows.getByRole('checkbox', { name: 'Bench' }))
  await userEvent.click(within(screen.getByRole('listitem', { name: 'Wall sits' })).getByRole('checkbox', { name: 'None needed' }))
  await waitFor(async () => expect([await saved(1), await saved(2)]).toEqual([['barbell', 'bench'], []]))

  await userEvent.click(screen.getByText('All of yours say what equipment they need'))
  expect(screen.queryByText('All of yours say what equipment they need')).not.toBeInTheDocument()
})

test('one ticked by mistake and unticked is not said again; a linked one unticked, or “None needed”, needs none', async () => {
  const { saved } = await seed()
  render(<ExercisesPage />)
  const chip = async (exercise: string, name: string) =>
    within(within(await screen.findByRole('group', { name: exercise })).getByRole('group', { name: `What ${exercise} needs` })).getByRole('checkbox', { name })
  await userEvent.click(await chip('Rows', 'Barbell'))
  await waitFor(async () => expect(await saved(1)).toEqual(['barbell']))
  await userEvent.click(await chip('Rows', 'Barbell'))
  await waitFor(async () => expect(await saved(1)).toBeNull())
  expect(within(screen.getByRole('group', { name: 'Rows' })).getByText('Equipment: not said')).toBeInTheDocument()
  await userEvent.click(await chip('Rows', 'None needed'))
  await waitFor(async () => expect(await saved(1)).toEqual([]))

  await userEvent.click(await chip('Dips', 'Dip bars')) // (not said would be the library's dip bars again)
  await waitFor(async () => expect(await saved(0)).toEqual([]))
})

test('what came with the link to the library goes with it, shown at once', async () => {
  const { api, saved } = await seed()
  await api.put('/api/exercises/2/library').send({ libraryId: 'overhead-press' }).expect(200) // the wrong one for Rows
  expect(await saved(1)).toEqual(['barbell'])
  render(<ExercisesPage />)
  const rows = within(await screen.findByRole('group', { name: 'Rows' }))
  expect(rows.getByText('Equipment: Barbell')).toBeInTheDocument()
  await userEvent.click(rows.getByRole('button', { name: /^Unlink/ }))
  expect(rows.getByText('Equipment: not said')).toBeInTheDocument()
  await waitFor(async () => expect(await saved(1)).toBeNull())
})

describe('the equipment you have', () => {
  const kit = async () => within(await screen.findByRole('group', { name: 'Equipment you have' }))

  test('everything until you untick something; everything ticked again is everything, later kinds too', async () => {
    const { api } = await seed()
    const saved = async () => (await api.get('/api/settings')).body.equipment
    render(<ExercisesPage tab="equipment" />)
    const barbell = (await kit()).getByRole('checkbox', { name: 'Barbell' })
    expect((await kit()).getAllByRole('checkbox', { checked: true })).toHaveLength(17)
    await userEvent.click(barbell)
    expect(barbell).not.toBeChecked()
    await waitFor(async () => expect(await saved()).toHaveLength(16))
    await userEvent.click(barbell)
    await waitFor(async () => expect(await saved()).toBeNull())
  })

  test('two quick taps are both saved, though the first is slower on its way', async () => {
    const { api } = await seed()
    render(<ExercisesPage tab="equipment" />)
    const chips = await kit()
    const release = holdFirstChange()
    await userEvent.click(chips.getByRole('checkbox', { name: 'Barbell' }))
    await userEvent.click(chips.getByRole('checkbox', { name: 'Bands' }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    release()
    await waitFor(async () => expect((await api.get('/api/settings')).body.equipment).toHaveLength(15))
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    expect((await api.get('/api/settings')).body.equipment).toHaveLength(15)
    expect(chips.getAllByRole('checkbox', { checked: true })).toHaveLength(15)
  })

  test('two quick taps are both kept, after "Untick all"', async () => {
    const { api } = await seed()
    render(<ExercisesPage tab="equipment" />)
    const chips = await kit()
    await userEvent.click(screen.getByRole('button', { name: 'Untick all' }))
    await userEvent.click(chips.getByRole('checkbox', { name: 'Bands' }))
    await userEvent.click(chips.getByRole('checkbox', { name: 'Pull-up bar' }))
    await waitFor(async () => expect((await api.get('/api/settings')).body.equipment).toEqual(['pull-up-bar', 'bands']))
    expect(chips.getAllByRole('checkbox', { checked: true })).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Tick all' }))
    await waitFor(async () => expect((await api.get('/api/settings')).body.equipment).toBeNull())
  })
})
