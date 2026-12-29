import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ExercisesPage } from './ExercisesPage.tsx'
import { openExercise } from '../../testing/open-exercise.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { notifySynced } from '../../offline/status.ts'

async function seed() {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Chest' })
  await api.post('/api/groups').send({ name: 'Triceps' })
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1, 2] })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [2] })
  return api
}

test('each exercise is a line with its muscles and what a set logs; a tap opens its settings, another closes them', async () => {
  const api = await seed()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1, 2], secondaryGroupIds: [2], measure: 'reps', track: 'weighted', archived: false })
  render(<ExercisesPage />)

  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })
  expect(await within(pushUps).findByText('Chest, helped by Triceps · reps + kg')).toBeInTheDocument()
  const line = within(pushUps).getByRole('button', { name: 'Push-ups' })
  expect(line).toHaveAccessibleDescription('Chest, helped by Triceps · reps + kg')
  expect(within(screen.getByRole('group', { name: 'Dips' })).getByText('Triceps · just the set')).toBeInTheDocument()
  for (const field of ['checkbox', 'combobox', 'switch'] as const) expect(screen.queryByRole(field)).not.toBeInTheDocument()

  await userEvent.click(line)
  expect(line).toHaveAttribute('aria-expanded', 'true')
  expect(within(pushUps).getByRole('checkbox', { name: 'Chest' })).toBeChecked()
  expect(within(screen.getByRole('group', { name: 'Dips' })).queryByRole('checkbox')).not.toBeInTheDocument()
  await userEvent.click(line)
  expect(within(pushUps).queryByRole('checkbox')).not.toBeInTheDocument()
  expect(line).toHaveFocus()
})

test('one in no muscle group says only what a set logs', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Garden work', groupIds: [] })
  render(<ExercisesPage />)
  expect(await screen.findByRole('button', { name: 'Garden work' })).toHaveAccessibleDescription('just the set')
})

test('lists the exercises A–Z, upper and lower case alike', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'band pull-aparts', groupIds: [] })
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Dips' })
  const names = screen.getAllByRole('group').map((row) => row.getAttribute('aria-label')) // (the fold-outs above have none)
  expect(names.filter(Boolean)).toEqual(['band pull-aparts', 'Dips', 'Push-ups'])
})

test('a muscle group is tapped to a main one, to one that helps and off again, each saved', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  const saved = async () => (await api.get('/api/exercises')).body[1]
  const chest = () => dips.getByRole('checkbox', { name: /^Chest/ })

  await userEvent.click(chest())
  expect(chest()).toBeChecked()
  await waitFor(async () => expect(await saved()).toMatchObject({ name: 'Dips', groupIds: [1, 2], secondaryGroupIds: [] }))
  await userEvent.click(chest())
  expect(chest()).toBePartiallyChecked()
  expect(chest()).toHaveAccessibleName('Chest, helps')
  await waitFor(async () => expect(await saved()).toMatchObject({ groupIds: [1, 2], secondaryGroupIds: [1] }))
  await userEvent.click(chest())
  expect(chest()).not.toBeChecked()
  await waitFor(async () => expect(await saved()).toMatchObject({ groupIds: [2], secondaryGroupIds: [] }))
})

test('the only main muscle stays while others help, and the card says why', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const pushUps = within(await openExercise('Push-ups'))
  await userEvent.click(pushUps.getByRole('checkbox', { name: 'Chest' }))
  await userEvent.click(pushUps.getByRole('checkbox', { name: 'Triceps' }))
  expect(pushUps.getByRole('checkbox', { name: 'Triceps' })).toBeChecked()
  expect(pushUps.getByRole('status')).toHaveTextContent('Triceps is its only main muscle: make another one main first.')
  await userEvent.click(pushUps.getByRole('checkbox', { name: 'Chest, helps' }))
  expect(pushUps.queryByRole('status')).not.toBeInTheDocument()
  await waitFor(async () => expect((await api.get('/api/exercises')).body[0]).toMatchObject({ groupIds: [2], secondaryGroupIds: [] }))
})

test('one linked to the library with other muscles is offered the library’s', async () => {
  const api = await seed()
  await api.post('/api/groups').send({ name: 'Shoulders' })
  await api.post('/api/groups').send({ name: 'Neck' }) // one of your own: not the library's, and kept
  await api.put('/api/exercises/2').send({ name: 'Dips', groupIds: [2, 4], measure: 'reps', archived: false })
  await api.put('/api/exercises/2/library').send({ libraryId: 'dip' })
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  expect(dips.getByText('Library muscles: Chest, helped by Triceps, Shoulders')).toBeInTheDocument()
  await userEvent.click(dips.getByRole('button', { name: "Use the library's muscles for Dips" }))
  expect(dips.getByRole('checkbox', { name: 'Chest' })).toHaveFocus() // its button is gone

  expect(dips.getByRole('checkbox', { name: 'Chest' })).toBeChecked()
  expect(dips.getByRole('checkbox', { name: 'Shoulders, helps' })).toBePartiallyChecked()
  expect(dips.queryByText(/^Library muscles/)).not.toBeInTheDocument()
  await waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ groupIds: [1, 2, 3, 4], secondaryGroupIds: [2, 3] }))
})

test('the library’s muscles change nothing else: bouldering logs what it did, just sessions or boulders', async () => {
  const api = startTestApi()
  for (const name of ['Fingers & forearms', 'Back & lats']) await api.post('/api/groups').send({ name })
  for (const track of ['sets', 'climbs']) {
    const { body } = await api.post('/api/exercises').send({ name: `Boulders (${track})`, groupIds: [2] })
    await api.put(`/api/exercises/${body.id}`).send({ name: body.name, groupIds: [2], measure: 'reps', archived: false, track, ownEffort: true })
  }
  await api.put('/api/exercises/1/library').send({ libraryId: 'bouldering' })
  await api.put('/api/exercises/2/library').send({ libraryId: 'bouldering' })
  render(<ExercisesPage />)
  for (const track of ['sets', 'climbs']) {
    await openExercise(`Boulders (${track})`)
    await userEvent.click(screen.getByRole('button', { name: `Use the library's muscles for Boulders (${track})` }))
  }
  await waitFor(async () =>
    expect((await api.get('/api/exercises')).body).toMatchObject([
      { track: 'sets', ownEffort: true, groupIds: [1, 2], secondaryGroupIds: [2] },
      { track: 'climbs', ownEffort: true, groupIds: [1, 2], secondaryGroupIds: [2] },
    ]),
  )
})

test('the groups and which of them help are saved together, as shown', async () => {
  const api = await seed()
  await api.post('/api/groups').send({ name: 'Shoulders' })
  const dips = { name: 'Dips', groupIds: [1, 2], measure: 'reps', archived: false }
  await api.put('/api/exercises/2').send({ ...dips, secondaryGroupIds: [2] })
  render(<ExercisesPage />)
  const card = within(await openExercise('Dips'))
  await api.put('/api/exercises/2').send({ ...dips, secondaryGroupIds: [1] }) // changed since, on another phone
  const saved = async () => (await api.get('/api/exercises')).body[1]

  await userEvent.click(card.getByRole('checkbox', { name: 'Shoulders' }))
  await waitFor(async () => expect(await saved()).toMatchObject({ groupIds: [1, 2, 3], secondaryGroupIds: [2] }))
})

test('another change leaves which groups help as the server has it', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const pushUps = within(await openExercise('Push-ups'))
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1, 2], secondaryGroupIds: [2], measure: 'reps', archived: false }) // on another phone
  await userEvent.click(pushUps.getByRole('switch', { name: /own effort/i }))
  await waitFor(async () => expect((await api.get('/api/exercises')).body[0]).toMatchObject({ ownEffort: true, groupIds: [1, 2], secondaryGroupIds: [2] }))
})

test('a tick while the exercises are read again (after a sync) stays, and the next one builds on it', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let held = false
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const answer = await toApi(url, init)
    if (url === '/api/exercises' && (init?.method ?? 'GET') === 'GET' && !held) {
      held = true // answered before the tick, arriving after it
      await released
    }
    return answer
  })
  act(() => notifySynced())
  await new Promise((resolve) => setTimeout(resolve, 50))

  await userEvent.click(within(dips).getByRole('checkbox', { name: 'Chest' }))
  release()
  await new Promise((resolve) => setTimeout(resolve, 100))
  await userEvent.click(within(screen.getByRole('group', { name: 'Dips' })).getByRole('checkbox', { name: 'Triceps' }))

  expect(within(screen.getByRole('group', { name: 'Dips' })).getByRole('checkbox', { name: 'Chest' })).toBeChecked()
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ groupIds: [1, 2], secondaryGroupIds: [2] }))
})

test('adds a new exercise, open to say what it trains', async () => {
  await seed()
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Dips' })

  await userEvent.type(screen.getByRole('textbox', { name: 'New exercise' }), 'Military press')
  await userEvent.click(screen.getByRole('button', { name: 'Add exercise' }))

  const press = await screen.findByRole('group', { name: 'Military press' })
  expect(within(press).getByRole('button', { name: 'Military press' })).toHaveAttribute('aria-expanded', 'true')
  expect(within(press).getByRole('checkbox', { name: 'Chest' })).not.toBeChecked()
  expect(screen.getByRole('textbox', { name: 'New exercise' })).toHaveValue('')
})

test('renames an exercise when leaving its name field', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')

  const name = within(dips).getByRole('textbox', { name: 'Exercise name' })
  await userEvent.clear(name)
  await userEvent.type(name, 'Ring dips')
  await userEvent.tab()

  expect(await screen.findByRole('group', { name: 'Ring dips' })).toBeInTheDocument()
  const saved = await api.get('/api/exercises')
  expect(saved.body[1].name).toBe('Ring dips')
})

test('one never used is deleted, not archived, and is back in the library', async () => {
  const api = await seed()
  await api.post('/api/setup/starter').send({ exercises: ['pistol-squat'] })
  render(<ExercisesPage />)
  const pistols = await openExercise('Pistol squat')
  expect(within(pistols).queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()

  await userEvent.click(within(pistols).getByRole('button', { name: 'Delete Pistol squat' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Delete "Pistol squat"?' })
  expect(dialog).toHaveTextContent('Nothing is logged with it yet, so nothing is lost. It leaves the plan, and you can add it again from the library.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

  await waitFor(() => expect(screen.queryByRole('group', { name: 'Pistol squat' })).not.toBeInTheDocument())
  expect(screen.queryByRole('list', { name: 'Archived exercises' })).not.toBeInTheDocument()
  expect((await api.get('/api/exercises')).body).toHaveLength(2)
  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  expect(await screen.findByRole('button', { name: 'Add Pistol squat' })).toBeEnabled()
})

test('one used on another device meanwhile is kept: the page says why and offers to archive it', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')
  await userEvent.click(within(dips).getByRole('button', { name: 'Delete Dips' }))
  await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 1 })
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }))

  expect(await screen.findByText('This exercise has been used by now, so it was not deleted. You can archive it.')).toBeInTheDocument()
  expect(await within(screen.getByRole('group', { name: 'Dips' })).findByRole('button', { name: 'Archive' })).toBeInTheDocument()
})

test('archives an exercise after asking: it leaves the list, its history stays', async () => {
  const api = await seed()
  await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 1 })
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')

  await userEvent.click(within(dips).getByRole('button', { name: 'Archive' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Archive "Dips"?' })
  expect(dialog).toHaveTextContent(
    'It leaves the plan, and its logged sets stay. Under Archive, at the end of this page, you can restore it or delete it for good.',
  )
  await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }))

  const archive = await screen.findByRole('list', { name: 'Archived exercises' })
  expect(await within(archive).findByText('Dips')).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Dips' })).not.toBeInTheDocument()
  expect((await api.get('/api/exercises')).body[1]).toMatchObject({ name: 'Dips', archived: true })
})

test('keeps the exercise when archiving is cancelled', async () => {
  const api = await seed()
  await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 1 })
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')

  await userEvent.click(within(dips).getByRole('button', { name: 'Archive' }))
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))

  expect(screen.getByRole('group', { name: 'Dips' })).toBeInTheDocument()
  expect((await api.get('/api/exercises')).body[1].archived).toBe(false)
})

test('restores an archived exercise', async () => {
  const api = await seed()
  await api.put('/api/exercises/2').send({ name: 'Dips', groupIds: [2], measure: 'reps', archived: true })
  render(<ExercisesPage />)
  const archive = await screen.findByRole('list', { name: 'Archived exercises' })

  await userEvent.click(await within(archive).findByRole('button', { name: 'Restore Dips' }))

  expect(await screen.findByRole('group', { name: 'Dips' })).toBeInTheDocument()
  expect((await api.get('/api/exercises')).body[1].archived).toBe(false)
})

test('deletes an archived exercise for good after asking', async () => {
  const api = await seed()
  await api.put('/api/exercises/2').send({ name: 'Dips', groupIds: [2], measure: 'reps', archived: true })
  render(<ExercisesPage />)
  const archive = await screen.findByRole('list', { name: 'Archived exercises' })

  await userEvent.click(await within(archive).findByRole('button', { name: 'Delete Dips' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Delete "Dips" for good?' })
  expect(dialog).toHaveTextContent('Its logged sets are deleted too. This cannot be undone.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body).toHaveLength(1))
  await vi.waitFor(() => expect(screen.queryByRole('list', { name: 'Archived exercises' })).not.toBeInTheDocument())
})

test('what Today asks for per set: just the set, reps or seconds, with or without kg', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')

  const perSet = within(dips).getByRole('combobox', { name: 'Per set, log' })
  expect(perSet).toHaveDisplayValue('just the set')

  await userEvent.selectOptions(perSet, 'seconds + kg')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ measure: 'seconds', track: 'weighted' }))

  await userEvent.selectOptions(perSet, 'just the set') // keeps what the numbers counted, for the sets noted so far
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ measure: 'seconds', track: 'sets' }))

  // Held with reps in that time (side plank hip dips), and back to plain seconds.
  await userEvent.selectOptions(perSet, 'seconds + reps in that time')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ measure: 'seconds', track: 'amount', countsReps: true }))
  expect(perSet).toHaveDisplayValue('seconds + reps in that time')
  await userEvent.selectOptions(perSet, 'seconds')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ track: 'amount', countsReps: false }))
})

test('per set, bands in place of kg: reps or seconds + bands', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const perSet = within(await openExercise('Dips')).getByRole('combobox', { name: 'Per set, log' })

  await userEvent.selectOptions(perSet, 'reps + bands')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ measure: 'reps', track: 'bands' }))
  expect(perSet).toHaveDisplayValue('reps + bands')
  await userEvent.selectOptions(perSet, 'seconds + reps in that time + bands')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ measure: 'seconds', track: 'bands', countsReps: true }))
  expect(perSet).toHaveDisplayValue('seconds + reps in that time + bands')
})

test('an exercise with bands says whether they help (assisted pull-ups); others are not asked', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  await userEvent.selectOptions(dips.getByRole('combobox', { name: 'Per set, log' }), 'reps + bands')
  const helps = dips.getByRole('switch', { name: 'Bands help: less is harder (assisted pull-ups)' })
  expect(helps).not.toBeChecked()
  await userEvent.click(helps)
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ track: 'bands', assisted: true }))
  await userEvent.selectOptions(dips.getByRole('combobox', { name: 'Per set, log' }), 'reps + kg')
  expect(dips.queryByRole('switch', { name: /^Bands help/ })).not.toBeInTheDocument()
})

test('per set, kg and bands together: % of body weight is offered as with kg, the bands never help', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  const perSet = dips.getByRole('combobox', { name: 'Per set, log' })
  await userEvent.selectOptions(perSet, 'reps + kg + bands')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ track: 'weighted_bands', measure: 'reps' }))
  expect(dips.getByRole('switch', { name: 'kg added to body weight' })).toBeInTheDocument()
  expect(dips.queryByRole('switch', { name: /^Bands help/ })).not.toBeInTheDocument()
  await userEvent.selectOptions(perSet, 'seconds + reps in that time + kg + bands')
  await vi.waitFor(async () =>
    expect((await api.get('/api/exercises')).body[1]).toMatchObject({ track: 'weighted_bands', measure: 'seconds', countsReps: true }),
  )
  expect(perSet).toHaveDisplayValue('seconds + reps in that time + kg + bands')
})

test('an exercise that logs reps can end each set with an easier variation; empty is none', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')
  expect(within(dips).queryByRole('textbox', { name: 'Easier variation' })).not.toBeInTheDocument() // just the set

  await userEvent.selectOptions(within(dips).getByRole('combobox', { name: 'Per set, log' }), 'reps')
  await userEvent.type(within(dips).getByRole('textbox', { name: 'Easier variation' }), ' Bench dips ')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ track: 'amount', easier: 'Bench dips' }))

  await userEvent.clear(within(dips).getByRole('textbox', { name: 'Easier variation' }))
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1].easier).toBeNull())
})

test('adds a muscle group, which every exercise can then be ticked for', async () => {
  await seed()
  render(<ExercisesPage />)
  await openExercise('Dips')

  await userEvent.type(screen.getByRole('textbox', { name: 'New muscle group' }), 'Shoulders')
  await userEvent.click(screen.getByRole('button', { name: 'Add muscle group' }))

  const dips = screen.getByRole('group', { name: 'Dips' })
  expect(await within(dips).findByRole('checkbox', { name: 'Shoulders' })).not.toBeChecked()
})

test('renames a muscle group', async () => {
  await seed()
  render(<ExercisesPage />)
  const groups = await screen.findByRole('list', { name: 'Muscle groups' })

  const chest = await within(groups).findByDisplayValue('Chest')
  await userEvent.clear(chest)
  await userEvent.type(chest, 'Chest & front delts')
  await userEvent.tab()

  const dips = await openExercise('Dips')
  expect(await within(dips).findByRole('checkbox', { name: 'Chest & front delts' })).toBeInTheDocument()
})

test('deletes a muscle group', async () => {
  await seed()
  render(<ExercisesPage />)
  const groups = await screen.findByRole('list', { name: 'Muscle groups' })
  await within(groups).findByDisplayValue('Chest')

  await userEvent.click(within(groups).getByRole('button', { name: 'Delete Chest' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Delete "Chest"?' })
  expect(dialog).toHaveTextContent('It is removed from all exercises. Logged sets stay.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

  await vi.waitFor(() => expect(within(groups).queryByDisplayValue('Chest')).not.toBeInTheDocument())
  const pushUps = await openExercise('Push-ups')
  expect(within(pushUps).queryByRole('checkbox', { name: 'Chest' })).not.toBeInTheDocument()
})

test('says so when a new exercise name is already taken', async () => {
  await seed()
  render(<ExercisesPage />)
  await screen.findByRole('group', { name: 'Dips' })

  await userEvent.type(screen.getByRole('textbox', { name: 'New exercise' }), 'Dips')
  await userEvent.click(screen.getByRole('button', { name: 'Add exercise' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('This name is already taken.')
  expect(screen.getByRole('textbox', { name: 'New exercise' })).toHaveValue('Dips')
})

test('a name or variation changed elsewhere shows, and a tap into its field and out leaves it', async () => {
  const api = await seed()
  await api.put('/api/exercises/2').send({ name: 'Dips', groupIds: [2], measure: 'reps', track: 'amount', archived: false })
  render(<ExercisesPage />)
  const card = await openExercise('Dips')
  await api.put('/api/exercises/2').send({ name: 'Ring dips', groupIds: [2], measure: 'reps', track: 'amount', archived: false, easier: 'Bench dips' })
  act(() => notifySynced())
  await screen.findByRole('group', { name: 'Ring dips' })
  const name = within(card).getByRole('textbox', { name: 'Exercise name' })
  const easier = within(card).getByRole('textbox', { name: 'Easier variation' })
  expect(name).toHaveValue('Ring dips')
  expect(easier).toHaveValue('Bench dips')

  await userEvent.click(name)
  await userEvent.click(easier)
  await userEvent.tab()
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect((await api.get('/api/exercises')).body.find((exercise: { id: number }) => exercise.id === 2)).toMatchObject({
    name: 'Ring dips',
    easier: 'Bench dips',
  })
})

test('puts the old name back when a rename is refused', async () => {
  await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')

  const name = within(dips).getByRole('textbox', { name: 'Exercise name' })
  await userEvent.clear(name)
  await userEvent.type(name, 'Push-ups')
  await userEvent.tab()

  expect(await screen.findByRole('alert')).toHaveTextContent('This name is already taken.')
  expect(within(dips).getByRole('textbox', { name: 'Exercise name' })).toHaveValue('Dips')
})

test('sets the activity a done set counts as and its minutes', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = await openExercise('Dips')

  const activity = await within(dips).findByRole('combobox', { name: 'Counts as activity' })
  expect(activity).toHaveValue('02054') // resistance training by default
  expect(within(dips).getByRole('textbox', { name: 'Minutes per set' })).toHaveValue('3')

  await userEvent.selectOptions(activity, '02022')
  const minutes = within(dips).getByRole('textbox', { name: 'Minutes per set' })
  await userEvent.clear(minutes)
  await userEvent.type(minutes, '2,5')
  await userEvent.tab()

  await vi.waitFor(async () =>
    expect((await api.get('/api/training-activities')).body[1]).toEqual({ exerciseId: 2, activityCode: '02022', minutesPerSet: 2.5 }),
  )

  await userEvent.selectOptions(activity, '')
  expect(within(dips).queryByRole('textbox', { name: 'Minutes per set' })).not.toBeInTheDocument()
  await vi.waitFor(async () => expect((await api.get('/api/training-activities')).body[1].activityCode).toBeNull())
})

test('the focus goes on to the next one when an exercise or a group goes', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Rows', groupIds: [] })
  await api.put('/api/days/2026-11-02/exercises/2').send({ setsDone: 1 }) // (Dips are used: archived, not deleted)
  render(<ExercisesPage />)
  const inDialog = async (name: string) => userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name }))

  await userEvent.click(within(await openExercise('Dips')).getByRole('button', { name: 'Archive' }))
  await inDialog('Archive')
  expect(screen.getByRole('button', { name: 'Push-ups' })).toHaveFocus()
  await openExercise('Push-ups')
  await userEvent.click(screen.getByRole('button', { name: 'Delete Push-ups' }))
  await inDialog('Delete')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Rows' })).toHaveFocus())

  await userEvent.click(screen.getByRole('button', { name: 'Delete Chest' }))
  await inDialog('Delete')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete Triceps' })).toHaveFocus())

  await userEvent.click(screen.getByRole('button', { name: 'Restore Dips' }))
  expect(screen.getByRole('button', { name: 'Add from library' })).toHaveFocus() // (none left in the archive)
})

test('Copy makes a new exercise with the same groups and settings under the name given, open to change it', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  await userEvent.click(dips.getByRole('button', { name: 'Copy Dips' }))
  const name = await screen.findByRole('textbox', { name: 'Name of the copy' })
  expect(name).toHaveValue('Dips (copy)')
  await userEvent.clear(name)
  await userEvent.type(name, 'Ring dips')
  await userEvent.click(screen.getByRole('button', { name: 'Copy' }))

  const ringDips = within(await screen.findByRole('group', { name: 'Ring dips' }))
  expect(ringDips.getByRole('checkbox', { name: 'Triceps' })).toBeChecked()
  expect(ringDips.getByRole('checkbox', { name: 'Chest' })).not.toBeChecked()
  expect((await api.get('/api/exercises')).body.map((e: { name: string }) => e.name)).toEqual(['Push-ups', 'Dips', 'Ring dips'])
})

test('Copy and Add exercise tapped twice add one, and say nothing is wrong', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const before = (await api.get('/api/exercises')).body.length
  await openExercise('Dips')
  await userEvent.click(screen.getByRole('button', { name: 'Copy Dips' }))
  await userEvent.dblClick(await screen.findByRole('button', { name: 'Copy' }))
  await screen.findByRole('group', { name: 'Dips (copy)' })
  await userEvent.type(screen.getByRole('textbox', { name: 'New exercise' }), 'Rows')
  await userEvent.dblClick(screen.getByRole('button', { name: 'Add exercise' }))
  await screen.findByRole('group', { name: 'Rows' })
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect((await api.get('/api/exercises')).body).toHaveLength(before + 2)
})

test('Copy closed while the copy is made and opened again: another can be made, and what is typed for it stays', async () => {
  await seed()
  render(<ExercisesPage />)
  const toApi = globalThis.fetch
  let answer = () => {}
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') await new Promise<void>((resolve) => (answer = resolve))
    return toApi(url, init)
  })
  await openExercise('Dips')
  await userEvent.click(screen.getByRole('button', { name: 'Copy Dips' }))
  await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Copy Dips' }))
  const name = screen.getByRole('textbox', { name: 'Name of the copy' })
  await userEvent.clear(name)
  await userEvent.type(name, 'Heavy dips')
  expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled()
  answer()
  expect(await screen.findByRole('group', { name: 'Dips (copy)', hidden: true })).toBeInTheDocument()
  expect(name).toHaveValue('Heavy dips')
  expect(name).toBeInTheDocument()
})

test('the copy of an exercise with a long name is offered a name that fits the 80 characters', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'N'.repeat(80), groupIds: [] })
  render(<ExercisesPage />)
  await openExercise('N'.repeat(80))
  await userEvent.click(screen.getByRole('button', { name: `Copy ${'N'.repeat(80)}` }))
  expect(await screen.findByRole('textbox', { name: 'Name of the copy' })).toHaveValue(`${'N'.repeat(73)} (copy)`)
  await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
  expect(await screen.findByRole('group', { name: `${'N'.repeat(73)} (copy)` })).toBeInTheDocument()
})

test('"kg added to body weight" (weighted only) and "Own effort" are switched per exercise', async () => {
  const api = await seed()
  await api.put('/api/exercises/2').send({ name: 'Dips', groupIds: [2], measure: 'reps', track: 'weighted', archived: false })
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  expect(within(await openExercise('Push-ups')).queryByRole('switch', { name: 'kg added to body weight' })).not.toBeInTheDocument()
  await userEvent.click(dips.getByRole('switch', { name: 'kg added to body weight' }))
  await userEvent.click(dips.getByRole('switch', { name: 'Own effort (RPE)' }))
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ bodyweight: true, ownEffort: true }))
})

test('a setting names what makes an exercise harder without kg, its unit and which way is harder', async () => {
  const api = await seed()
  await api.put('/api/exercises/1').send({ name: 'Push-ups', groupIds: [1, 2], measure: 'reps', track: 'amount', archived: false })
  render(<ExercisesPage />)
  const pushUps = within(await openExercise('Push-ups'))
  expect(within(await openExercise('Dips')).queryByRole('textbox', { name: 'Setting' })).not.toBeInTheDocument() // just the set

  await userEvent.type(pushUps.getByRole('textbox', { name: 'Setting' }), 'Feet to hands')
  await userEvent.type(pushUps.getByRole('textbox', { name: 'Setting unit' }), 'cm')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[0].setting).toEqual({ name: 'Feet to hands', unit: 'cm', harder: 'less' }))
  await userEvent.selectOptions(pushUps.getByRole('combobox', { name: 'Which way is harder' }), 'more')
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[0].setting.harder).toBe('more'))

  await userEvent.clear(pushUps.getByRole('textbox', { name: 'Setting' }))
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/exercises')).body[0].setting).toBeNull())
})

test('the bands you own, the gyms you boulder in and the equipment you have are on tabs of their own', async () => {
  const api = await seed()
  await api.post('/api/bands').send({ name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 })
  render(<ExercisesPage />)
  const headings = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
  await screen.findByRole('heading', { name: 'Exercises' })
  expect(headings()).toEqual(['Exercises', 'Muscle groups'])

  await userEvent.click(screen.getByRole('tab', { name: 'Bands' }))
  const bands = await screen.findByRole('list', { name: 'Bands' })
  expect(within(bands).getByRole('listitem', { name: 'Red' })).toHaveTextContent('Red7–16 kg× 2')
  expect(headings()).toEqual(['Bands'])
  await userEvent.click(screen.getByRole('tab', { name: 'Gyms' }))
  expect(headings()).toEqual(['Gyms'])
  await userEvent.click(screen.getByRole('tab', { name: 'Equipment' }))
  expect(await screen.findByRole('group', { name: 'Equipment you have' })).toBeInTheDocument()
})

test('sent to add a gym, the page opens on Gyms with the form', async () => {
  await seed()
  render(<ExercisesPage tab="gyms" addGym />)
  const name = within(await screen.findByRole('form', { name: 'New gym' })).getByRole('textbox', { name: 'Name of the gym' })
  await waitFor(() => expect(name).toHaveFocus()) // (an effect gives it, a moment after the form is there)
})

test('exercises that look like library ones are linked one by one; a link under another name can be taken off again', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Military press', groupIds: [2] })
  render(<ExercisesPage />)
  await userEvent.click(await screen.findByText('3 of yours look like library exercises'))
  const link = (name: string) => screen.getByRole('button', { name })
  expect(within(screen.getByRole('list', { name: 'Exercises to link' })).getAllByRole('listitem')).toHaveLength(3)

  // The focus goes on to the next one's Link, after the last one to the line that opens the list, then to the library.
  await userEvent.click(link('Link Dips to Dip'))
  expect(link('Link Military press to Overhead press')).toHaveFocus()
  expect(screen.getByText('2 of yours look like library exercises')).toBeInTheDocument()
  await userEvent.click(link('Link Push-ups to Push-up'))
  expect(screen.getByText('1 of yours looks like a library exercise')).toHaveFocus()
  await userEvent.click(link('Link Military press to Overhead press'))
  expect(link('Add from library')).toHaveFocus()

  const military = await openExercise('Military press')
  expect(within(military).getByText('Library: Overhead press')).toBeInTheDocument()
  expect(within(military).getByRole('checkbox', { name: 'Triceps' })).toBeChecked() // its groups stay
  const linked = async () => (await api.get('/api/exercises')).body.map((e: { libraryId: string | null }) => e.libraryId)
  await waitFor(async () => expect(await linked()).toEqual(['push-up', 'dip', 'overhead-press']))

  await userEvent.click(within(military).getByRole('button', { name: 'Unlink Military press from Overhead press' }))
  expect(await screen.findByText('1 of yours looks like a library exercise')).toBeInTheDocument()
  await waitFor(async () => expect(await linked()).toEqual(['push-up', 'dip', null]))
  expect((await api.get('/api/exercises')).body[2]).toMatchObject({ name: 'Military press', groupIds: [2] })
})

test('one linked under the library’s own name, in any language, shows no link to take off', async () => {
  const api = startTestApi()
  for (const [index, [name, libraryId]] of [
    ['Plank', 'plank'],
    ['Kniebeuge', 'back-squat'],
    ['Squats', 'back-squat'],
  ].entries()) {
    await api.post('/api/exercises').send({ name, groupIds: [] })
    await api.put(`/api/exercises/${index + 1}/library`).send({ libraryId })
  }
  render(<ExercisesPage />)
  for (const name of ['Plank', 'Kniebeuge', 'Squats']) await openExercise(name)
  expect(within(screen.getByRole('group', { name: 'Squats' })).getByText('Library: Back squat')).toBeInTheDocument()
  expect(screen.getAllByText(/^Library: /)).toHaveLength(1)
})

test('one like a library exercise that an archived one of yours is linked to is not suggested', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Old dips', groupIds: [] })
  await api.put('/api/exercises/3/library').send({ libraryId: 'dip' })
  const old = (await api.get('/api/exercises')).body[2]
  await api.put('/api/exercises/3').send({ ...old, archived: true })
  render(<ExercisesPage />)
  await userEvent.click(await screen.findByText('1 of yours looks like a library exercise')) // the push-ups alone
  expect(screen.getByRole('button', { name: 'Link Push-ups to Push-up' })).toBeInTheDocument()
})

test('the rest after a set is typed in seconds; a number that is no rest is marked and not saved', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  const field = () => dips.getByRole('textbox', { name: 'Rest after a set in seconds' })
  const saved = async () => (await api.get('/api/exercises')).body[1].restSeconds
  await userEvent.type(field(), '180')
  await userEvent.tab()
  await vi.waitFor(async () => expect(await saved()).toBe(180))

  await userEvent.type(field(), '0') // 1800
  expect(field()).toBeValid()
  await userEvent.type(field(), '0')
  expect(field()).toBeInvalid()
  await userEvent.tab()
  expect(await saved()).toBe(180)

  await userEvent.clear(field())
  await userEvent.tab()
  await vi.waitFor(async () => expect(await saved()).toBeNull())
})

test('a change sends only itself, so one from an older list takes nothing else back', async () => {
  const api = await seed()
  const dips = { name: 'Dips', groupIds: [2], measure: 'seconds', track: 'amount', archived: false }
  await api.put('/api/exercises/2').send(dips)
  render(<ExercisesPage />)
  const card = within(await openExercise('Dips'))
  // changed since, on another phone
  const setting = { name: 'Edge', unit: 'mm', harder: 'less' }
  await api.put('/api/exercises/2').send({ ...dips, restSeconds: 210, setting, countsReps: true })
  const saved = async () => (await api.get('/api/exercises')).body[1]

  await userEvent.click(card.getByRole('checkbox', { name: 'Chest' }))
  await waitFor(async () => expect((await saved()).groupIds).toEqual([1, 2]))
  expect(await saved()).toMatchObject({ restSeconds: 210, setting, countsReps: true })

  // What a set logs is one choice of several fields: all of it is sent.
  await userEvent.selectOptions(card.getByRole('combobox', { name: 'Per set, log' }), 'weighted seconds')
  await waitFor(async () => expect((await saved()).track).toBe('weighted'))
  expect(await saved()).toMatchObject({ measure: 'seconds', countsReps: false, restSeconds: 210, setting })
})

/** Changes wait for their answer until letGo(); later ones don't. `sent` are all of them. */
function holdChanges() {
  const toApi = globalThis.fetch
  const waiting: (() => void)[] = []
  const sent: string[] = []
  let holding = true
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      sent.push(`${init.method} ${url}`)
      if (holding) await new Promise<void>((resolve) => waiting.push(resolve))
    }
    return toApi(url, init)
  })
  return {
    sent,
    letGo() {
      holding = false
      waiting.forEach((answer) => answer())
    },
  }
}

test('a refused name does not take the change after it along, and is still said', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  const { letGo } = holdChanges()
  const name = dips.getByRole('textbox', { name: 'Exercise name' })
  await userEvent.clear(name)
  await userEvent.type(name, 'Push-ups')
  await userEvent.click(dips.getByRole('switch', { name: 'Own effort (RPE)' }))
  letGo()
  await waitFor(async () => expect((await api.get('/api/exercises')).body[1]).toMatchObject({ name: 'Dips', ownEffort: true }))
  await waitFor(() => expect(name).toHaveValue('Dips'))
  expect(screen.getByRole('alert')).toHaveTextContent('This name is already taken.')
})

test('deleted with a change of it still waiting for the one before: that one is not sent, and nothing is said to be missing', async () => {
  const api = await seed()
  render(<ExercisesPage />)
  const dips = within(await openExercise('Dips'))
  const { sent, letGo } = holdChanges()
  const name = dips.getByRole('textbox', { name: 'Exercise name' })
  await userEvent.type(name, ' 2')
  await userEvent.tab()
  await userEvent.type(name, '3')
  await userEvent.click(dips.getByRole('button', { name: /^Delete/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  letGo()
  await waitFor(() => expect(screen.queryByRole('group', { name: /^Dips/ })).not.toBeInTheDocument())
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(sent).toEqual(['PUT /api/exercises/2', 'DELETE /api/exercises/2?unused=1'])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect((await api.get('/api/exercises')).body).toHaveLength(1)
})

test('the next name typed while the one before is still being added stays', async () => {
  await seed()
  render(<ExercisesPage />)
  const field = await screen.findByRole('textbox', { name: 'New exercise' })
  const { letGo } = holdChanges()
  await userEvent.type(field, 'Rows')
  await userEvent.click(screen.getByRole('button', { name: 'Add exercise' }))
  await userEvent.clear(field)
  await userEvent.type(field, 'Curls')
  letGo()
  await screen.findByRole('group', { name: 'Rows' })
  expect(field).toHaveValue('Curls')
})
