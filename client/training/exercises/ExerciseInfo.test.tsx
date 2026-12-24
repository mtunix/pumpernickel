// The info of a library exercise (how it is done, its muscles, its equipment), from each place that opens it.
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
