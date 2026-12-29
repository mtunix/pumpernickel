// The info of a library exercise (how it is done, its muscles, its equipment, its variations), from each place that opens it.
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { howTo as german } from '../../../shared/training/library/how-to.de.ts'
import { howTo as english } from '../../../shared/training/library/how-to.en.ts'
import { setLanguage } from '../../i18n/index.ts'
import { LibrarySheet } from '../../setup/LibrarySheet.tsx'
import { startTestApi } from '../../testing/test-api.ts'
import { TrainingPage } from '../TrainingPage.tsx'
import { ExercisesPage } from './ExercisesPage.tsx'
import { howToLoaders } from './how-to.ts'

/** The field as it is on the page now (one held from before could be of a card taken away since). */
const repsOfNextSet = (name: string) => within(screen.getByRole('listitem', { name })).getByRole('textbox', { name: 'Reps of next set' })

test('Add from library: the i of an exercise says how it is done, its muscles, its equipment and that it counts per side', async () => {
  startTestApi()
  render(<LibrarySheet open onOpenChange={() => {}} have={[]} onAdded={() => {}} />)
  const library = await screen.findByRole('dialog', { name: 'Add from library' })
  await userEvent.type(within(library).getByRole('searchbox', { name: 'Find an exercise' }), 'pistol')
  await userEvent.click(within(library).getByRole('button', { name: 'About Pistol squat' }))

  const info = await screen.findByRole('dialog', { name: 'Pistol squat' })
  expect(await within(info).findByText(english['pistol-squat'])).toBeInTheDocument()
  expect(info).toHaveTextContent('Main musclesQuads, Glutes')
  expect(info).toHaveTextContent('Also trainsCore')
  expect(info).toHaveTextContent('Equipmentnone')
  expect(info).toHaveTextContent('Countedper side')

  // Closed, the library is as it was, the focus where it was.
  await userEvent.click(within(info).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Pistol squat' })).not.toBeInTheDocument())
  expect(within(library).getByRole('searchbox', { name: 'Find an exercise' })).toHaveValue('pistol')
  expect(within(library).getByRole('button', { name: 'About Pistol squat' })).toHaveFocus()
})

test('a step of a skill leads to that skill; not from its own page, nor out of the first-run setup', async () => {
  startTestApi()
  const info = <LibrarySheet open onOpenChange={() => {}} have={[]} onAdded={() => {}} />
  const page = render(info)
  await userEvent.click(await screen.findByRole('button', { name: 'About Tuck front lever' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Part of: Front lever' }))
  expect(window.location.pathname).toBe('/more/skills/front-lever')
  expect(screen.queryByRole('button', { name: /^Part of/ })).not.toBeInTheDocument()
  page.unmount()

  window.history.replaceState(null, '', '/welcome')
  render(info)
  await userEvent.click(await screen.findByRole('button', { name: 'About Tuck front lever' }))
  expect(await screen.findByRole('dialog', { name: 'Tuck front lever' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Part of/ })).not.toBeInTheDocument()
})

test('in German: the German text', async () => {
  startTestApi()
  setLanguage('de-DE')
  render(<LibrarySheet open onOpenChange={() => {}} have={[]} onAdded={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Infos zu Klimmzug mit Zusatzgewicht' }))
  const info = await screen.findByRole('dialog', { name: 'Klimmzug mit Zusatzgewicht' })
  expect(await within(info).findByText(german['weighted-pull-up'])).toBeInTheDocument()
  expect(info).toHaveTextContent('AusrüstungKlimmzugstange, Zusatzgewicht (Gürtel, Weste, Scheiben)')
  expect(info).not.toHaveTextContent('pro Seite')
})

test("when the texts can't be loaded, the info says so and shows the rest, and Try again loads them", async () => {
  startTestApi()
  vi.spyOn(howToLoaders, 'en').mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
  render(<LibrarySheet open onOpenChange={() => {}} have={[]} onAdded={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: 'About Plank' }))
  const info = await screen.findByRole('dialog', { name: 'Plank' })
  expect(await within(info).findByRole('status')).toHaveTextContent("How it is done couldn't be loaded. Check your connection, or reload the app.")
  expect(info).toHaveTextContent('Main musclesCore') // the rest is there
  await userEvent.click(within(info).getByRole('button', { name: 'Try again' }))
  expect(await within(info).findByText(english.plank)).toBeInTheDocument()
})

test('Exercises: one linked to the library has its info, under your name for it; your own have none', async () => {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Military press', groupIds: [] })
  await api.post('/api/exercises').send({ name: 'Garden work', groupIds: [] })
  await api.put('/api/exercises/1/library').send({ libraryId: 'overhead-press' })
  render(<ExercisesPage />)

  expect(within(await screen.findByRole('group', { name: 'Garden work' })).queryByRole('button', { name: /^How to do it/ })).not.toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('group', { name: 'Military press' })).getByRole('button', { name: 'How to do it: Military press' }))
  const info = await screen.findByRole('dialog', { name: 'Military press' })
  expect(info).toHaveTextContent('Library: Overhead press')
  expect(await within(info).findByText(english['overhead-press'])).toBeInTheDocument()
})

test("Training: the name on a linked exercise's card opens its info, and a set being typed stays", async () => {
  const api = startTestApi()
  await api.post('/api/setup/starter').send({ exercises: ['plank', 'push-up'] })
  await api.post('/api/exercises').send({ name: 'Garden work', groupIds: [] })
  for (const exerciseId of [2, 3]) await api.post('/api/plan').send({ weekday: 1, exerciseId, sets: '3', reps: '8–12', notes: '', optional: false })
  render(<TrainingPage today="2026-11-02" />)

  const card = within(await screen.findByRole('listitem', { name: 'Push-up' }))
  const reps = await card.findByRole('textbox', { name: 'Reps of next set' })
  await userEvent.type(reps, '11')
  await userEvent.click(card.getByRole('button', { name: 'About Push-up' }))
  const info = await screen.findByRole('dialog', { name: 'Push-up' })
  expect(await within(info).findByText(english['push-up'])).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(repsOfNextSet('Push-up')).toHaveValue('11')

  await userEvent.click(screen.getByRole('button', { name: /^Garden work/ }))
  const own = within(screen.getByRole('listitem', { name: 'Garden work' }))
  expect(own.getByRole('button', { name: /^Log set 1/ })).toBeInTheDocument()
  expect(own.queryByRole('button', { name: /^About/ })).not.toBeInTheDocument()
})

test('Add from library: one you archived is restored with a tap, not shown as added', async () => {
  const api = startTestApi()
  await api.post('/api/setup/starter').send({ exercises: ['plank'] })
  const [plank] = (await api.get('/api/exercises')).body
  await api.put(`/api/exercises/${plank.id}`).send({ ...plank, archived: true })
  render(<ExercisesPage />)
  await screen.findByRole('list', { name: 'Archived exercises' })
  await userEvent.click(screen.getByRole('button', { name: 'Add from library' }))
  const library = within(await screen.findByRole('dialog', { name: 'Add from library' }))
  await userEvent.type(library.getByRole('searchbox', { name: 'Find an exercise' }), 'plank')

  const restore = library.getByRole('button', { name: 'Restore Plank' })
  expect(restore).toHaveTextContent('archived')
  await userEvent.click(restore)
  expect(await library.findByRole('button', { name: 'Plank, added' })).toBeDisabled()
  await waitFor(async () => expect((await api.get('/api/exercises')).body).toMatchObject([{ name: 'Plank', archived: false }]))
})

describe('variations', () => {
  /** The info of an exercise of yours on Exercises, opened. */
  async function openInfo(name: string) {
    await userEvent.click(within(await screen.findByRole('group', { name })).getByRole('button', { name: `How to do it: ${name}` }))
    return within(await screen.findByRole('dialog', { name }))
  }

  test('the next easier and harder one are added with a tap; then you have them', async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ exercises: ['archer-push-up'] })
    render(<ExercisesPage />)
    const info = await openInfo('Archer push-up')
    const [easier, harder] = within(info.getByRole('list', { name: 'Variations' })).getAllByRole('listitem')
    expect(easier).toHaveTextContent('EasierDecline push-up')
    expect(harder).toHaveTextContent('HarderOne-arm push-up')

    await userEvent.click(within(harder).getByRole('button', { name: 'Add One-arm push-up' }))
    await waitFor(() => expect(harder).toHaveTextContent('You have it'))
    expect(within(harder).queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument()
    expect(within(easier).getByRole('button', { name: 'Add Decline push-up' })).toBeInTheDocument()
    const all = (await api.get('/api/exercises')).body as { libraryId: string }[]
    expect(all.map(({ libraryId }) => libraryId).sort()).toEqual(['archer-push-up', 'one-arm-push-up'])
  })

  test('a tap on a variation opens its info, which can add it too, and Back leads back', async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ exercises: ['sliding-leg-curl'] })
    render(<ExercisesPage />)
    const info = await openInfo('Sliding leg curl')
    expect(info.queryByRole('button', { name: /^Back/ })).not.toBeInTheDocument()

    await userEvent.click(info.getByRole('button', { name: 'About Single-leg sliding leg curl' }))
    const next = within(await screen.findByRole('dialog', { name: 'Single-leg sliding leg curl' }))
    expect(await next.findByText(english['single-leg-sliding-leg-curl'])).toBeInTheDocument()
    expect(next.getByRole('button', { name: 'Back to Sliding leg curl' })).toHaveFocus()
    await userEvent.click(next.getByRole('button', { name: 'Add to your exercises' }))
    expect(next.getByRole('status')).toHaveTextContent('You have it')
    expect(next.getByRole('status')).toHaveFocus() // (the button that had it is gone)
    await waitFor(() => expect(next.queryByRole('button', { name: 'Add to your exercises' })).not.toBeInTheDocument())
    await waitFor(async () => expect((await api.get('/api/exercises')).body).toHaveLength(2))

    await userEvent.click(next.getByRole('button', { name: 'About Negative Nordic curl' })) // and on
    const third = within(await screen.findByRole('dialog', { name: 'Negative Nordic curl' }))
    await userEvent.click(third.getByRole('button', { name: 'Back to Single-leg sliding leg curl' }))
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Single-leg sliding leg curl' })).getByRole('button', { name: 'Back to Sliding leg curl' }),
    )
    const first = within(await screen.findByRole('dialog', { name: 'Sliding leg curl' }))
    expect(first.getByRole('list', { name: 'Variations' })).toHaveTextContent('HarderSingle-leg sliding leg curlYou have it')
    expect(first.getByRole('button', { name: 'About Single-leg sliding leg curl' })).toHaveFocus()
  })

  test('one you archived is restored with a tap', async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ exercises: ['pull-up', 'negative-pull-up'] })
    const negative = (await api.get('/api/exercises')).body.find((e: { libraryId: string }) => e.libraryId === 'negative-pull-up')
    await api.put(`/api/exercises/${negative.id}`).send({ ...negative, name: 'Slow pull-ups', archived: true })
    render(<ExercisesPage />)
    const info = await openInfo('Pull-up')
    await userEvent.click(info.getByRole('button', { name: 'Restore Slow pull-ups' }))
    await waitFor(() =>
      expect(info.getByRole('list', { name: 'Variations' })).toHaveTextContent('EasierNegative pull-upYou have it as Slow pull-ups' + 'Harder'),
    )
    const all = (await api.get('/api/exercises')).body
    expect(all).toHaveLength(2)
    expect(all.map(({ archived }: { archived: boolean }) => archived)).toEqual([false, false])
  })

  test('one you have is shown under your name instead: linked, archived, or only looking like it', async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ exercises: ['dip', 'negative-dip', 'pull-up', 'negative-pull-up'] })
    const [dip, , pullUp, negative] = (await api.get('/api/exercises')).body
    await api.put(`/api/exercises/${negative.id}`).send({ ...negative, name: 'Slow pull-ups', archived: true })
    await api.put(`/api/exercises/${dip.id}/library`).send({ libraryId: null })
    await api.put(`/api/exercises/${dip.id}`).send({ ...dip, name: 'Dips' })
    expect(pullUp.name).toBe('Pull-up')
    render(<ExercisesPage />)

    const pull = (await openInfo('Pull-up')).getByRole('list', { name: 'Variations' })
    expect(pull).toHaveTextContent('EasierNegative pull-upYou have it as Slow pull-ups, archived')
    expect(within(pull).queryByRole('img', { name: 'You have it' })).not.toBeInTheDocument() // (its tick says no more than that)
    expect(
      within(pull)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['About Slow pull-ups', 'Restore Slow pull-ups', 'About Weighted pull-up', 'Add Weighted pull-up'])
    await userEvent.keyboard('{Escape}')

    const negativeDip = (await openInfo('Negative dip')).getByRole('list', { name: 'Variations' })
    expect(negativeDip).toHaveTextContent('HarderDipYou have it as Dips')
    expect(within(negativeDip).queryByRole('button', { name: /^(Add|Restore)/ })).not.toBeInTheDocument()
  })

  test('one the server refuses is not shown as yours; an exercise without a family has none', async () => {
    startTestApi()
    const api = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response(JSON.stringify({ error: 'No POST' }), { status: 500 }) : api(url, init),
    )
    render(<LibrarySheet open onOpenChange={() => {}} have={[]} onAdded={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'About Tuck L-sit' }))
    const info = within(await screen.findByRole('dialog', { name: 'Tuck L-sit' }))
    await userEvent.click(info.getByRole('button', { name: 'Add One-leg L-sit' }))
    expect(await info.findByRole('alert')).toHaveTextContent('No POST')
    expect(info.getByRole('button', { name: 'Add One-leg L-sit' })).toBeInTheDocument()
    await userEvent.click(info.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tuck L-sit' })).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'About Max hangs' }))
    await screen.findByRole('dialog', { name: 'Max hangs' })
    expect(screen.queryByRole('list', { name: 'Variations' })).not.toBeInTheDocument()
  })

  test("Training: the next step names a linked exercise's harder variation, by your name for it; adding one keeps the set being typed", async () => {
    const api = startTestApi()
    await api.post('/api/setup/starter').send({ exercises: ['push-up', 'decline-push-up'] })
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '1', reps: '4–8', notes: '', optional: false })
    await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 1 })
    await api.put('/api/days/2026-10-26/exercises/1/sets/1').send({ reps: 8, weightKg: null, easierReps: null, timedReps: null })
    const decline = (await api.get('/api/exercises')).body.find((e: { libraryId: string }) => e.libraryId === 'decline-push-up')
    await api.put(`/api/exercises/${decline.id}`).send({ ...decline, name: 'Feet on a chair' })
    render(<TrainingPage today="2026-11-02" />)

    const card = within(await screen.findByRole('listitem', { name: 'Push-up' }))
    expect(await card.findByText('Every set reached 4–8 reps last time: add weight or a harder variation, such as Feet on a chair.')).toBeInTheDocument()
    const reps = card.getByRole('textbox', { name: 'Reps of next set' })
    await userEvent.clear(reps)
    await userEvent.type(reps, '11')
    await userEvent.click(card.getByRole('button', { name: 'About Push-up' }))
    const info = within(await screen.findByRole('dialog', { name: 'Push-up' }))
    await userEvent.click(info.getByRole('button', { name: 'Add Knee push-up' }))
    expect(await info.findByText('You have it')).toBeInTheDocument() // the page has read your exercises again
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(repsOfNextSet('Push-up')).toHaveValue('11')
  })
})
