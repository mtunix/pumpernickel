// The first-run setup, More → Plan and More → Exercises in German: texts, weekday names, numbers and dates per locale.
// (The starter content itself is still English in this branch: localStarter() is translated elsewhere.)
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ExercisesPage } from '../training/exercises/ExercisesPage.tsx'
import { PlanPage } from '../training/plan/PlanPage.tsx'
import { foodDataText } from '../food-data/food-data-text.ts'
import { WelcomePage } from '../setup/WelcomePage.tsx'
import { openExercise } from '../testing/open-exercise.ts'
import { startTestApi } from '../testing/test-api.ts'
import { setLanguage } from './index.ts'

const step = (title: string) => screen.findByRole('region', { name: title })
const click = async (scope: HTMLElement, name: string | RegExp) => userEvent.click(within(scope).getByRole('button', { name }))

test('the setup in German: steps, units, "About you" with a decimal comma, the kcal target as "2.150 kcal"', async () => {
  const api = startTestApi()
  setLanguage('de-DE')
  window.history.replaceState(null, '', '/welcome')
  render(<WelcomePage today="2026-12-16" />)

  const welcome = await step('Willkommen')
  expect(await screen.findByRole('list', { name: 'Schritt 1 von 6' })).toBeInTheDocument() // (once the server said the food step is this admin's)
  expect(screen.getByRole('button', { name: 'Einrichtung überspringen' })).toBeInTheDocument()
  await click(welcome, /Los geht’s/)

  const uses = await step('Wofür nutzt du es?')
  expect(within(uses).getByRole('checkbox', { name: /^Ernährung/ })).toBeChecked()
  const units = within(within(uses).getByRole('radiogroup', { name: 'Einheiten' }))
  expect(units.getByRole('radio', { name: /^Metrisch/ })).toHaveAttribute('aria-checked', 'true')
  expect(units.getByRole('radio', { name: /^Metrisch/ })).toHaveTextContent('70 kg · 175 cm')
  expect(units.getByRole('radio', { name: /^Imperial/ })).toHaveTextContent('154 lb · 5′ 9″')
  await click(uses, /Weiter/)

  const you = await step('Über dich')
  const save = within(you).getByRole('button', { name: /Speichern/ })
  await userEvent.click(within(you).getByRole('radio', { name: 'Weiblich' }))
  await userEvent.type(within(you).getByLabelText('Geburtsdatum'), '1994-03-08')
  await userEvent.type(within(you).getByRole('textbox', { name: 'Größe (cm)' }), '168,5')
  await userEvent.type(within(you).getByRole('textbox', { name: 'Gewicht heute (kg)' }), '64,5')
  const activity = within(within(you).getByRole('radiogroup', { name: 'Aktivität an einem Tag ohne Training' }))
  await userEvent.click(activity.getByRole('radio', { name: /^Oft auf den Beinen/ }))
  await userEvent.click(within(you).getByRole('radio', { name: 'Abnehmen' }))
  expect(within(you).getByRole('radio', { name: 'Stetig, 0,5 %' })).toBeChecked()
  expect(within(you).getByRole('radio', { name: 'Sanft, 0,25 %' })).not.toBeChecked()
  expect(you).toHaveTextContent('% des Körpergewichts pro Woche')
  await userEvent.click(save)

  const target = await step('Dein Ziel')
  expect(target).toHaveTextContent(/\d\.\d{3} kcal/) // "2.150 kcal": grouped with a point in German
  expect(target).toHaveTextContent('pro Tag, vor Training und anderer Aktivität')
  expect(target).toHaveTextContent('Mehr → Profil & Ziele')
  expect((await api.get('/api/profile')).body).toMatchObject({ heightCm: 168.5, pal: 1.6, goal: 'cut', ratePct: 0.5 })
  expect((await api.get('/api/weights?from=2026-12-16&to=2026-12-16')).body.weighIns).toEqual([{ date: '2026-12-16', kg: 64.5 }])
  await click(target, /Weiter/)

  const training = await step('Dein Training')
  const plans = within(within(training).getByRole('radiogroup', { name: 'Startplan' }))
  expect(plans.getAllByText('3 Tage pro Woche')).toHaveLength(2)
  expect(within(training).getByRole('switch', { name: /Auch 46 gängige Übungen hinzufügen/ })).not.toBeChecked()
  await userEvent.click(plans.getAllByRole('radio')[2]) // bodyweight at home (its name comes from localStarter())
  await click(training, 'Weiter: deine Tage')
  expect(within(training).getByRole('button', { name: 'Mittwoch' })).toHaveTextContent('Mi')
  await click(training, 'Diesen Plan nehmen')
  const plan = await step('Dein Plan')
  expect(plan).toHaveTextContent('14 Übungen und 16 Plan-Einträge hinzugefügt, dazu 12 Muskelgruppen.')
  await click(plan, /Weiter/)

  const food = await step('Lebensmitteldaten')
  expect(food).toHaveTextContent('Noch keine Lebensmitteldaten')
  expect(food).toHaveTextContent('etwa 1,5 GB')
  await click(food, /Weiter/)

  const done = await step('Alles bereit')
  expect(
    within(done)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim()),
  ).toEqual(['Ersten Satz erfassen', 'Erste Mahlzeit erfassen'])
  await waitFor(async () => expect((await api.get('/api/setup')).body.needed).toBe(false))
})

test('the food data in German: the count grouped with a point, the import date', () => {
  setLanguage('de-DE')
  const status = { databaseMissing: false as const, importedAt: '2026-12-07T10:00:00Z', bls: { version: null, rows: 7000 }, off: { version: null, rows: 5345 } }
  expect(foodDataText(status)).toBe('Die Lebensmitteldaten sind da: 12.345 Lebensmittel und Produkte, importiert am 7. Dez. 2026.')
})

test('More → Plan in German: weekday names, rest days, the plan range and the weekly volume', async () => {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Back' })
  await api.post('/api/groups').send({ name: 'Triceps' })
  await api.post('/api/exercises').send({ name: 'Pull-ups', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [2] })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: '', optional: false })
  await api.post('/api/plan').send({ weekday: 3, exerciseId: 2, sets: '16', reps: '8–12', notes: '', optional: false })
  await api.put('/api/plans/1').send({ startsOn: '2020-01-06' })
  setLanguage('de-DE')
  render(<PlanPage />)

  const monday = await screen.findByRole('region', { name: 'Montag' })
  expect(monday).toHaveTextContent('1 Übung')
  const pullUps = within(within(monday).getByRole('group', { name: 'Pull-ups' }))
  expect(pullUps.getByRole('textbox', { name: 'Sätze' })).toHaveValue('4')
  expect(pullUps.getByRole('textbox', { name: 'Wiederholungen' })).toHaveValue('4–8')
  expect(pullUps.getByRole('switch', { name: 'Optional' })).not.toBeChecked()
  expect(screen.getByRole('region', { name: 'Dienstag' })).toHaveTextContent('Ruhetag')
  expect(screen.getByRole('region', { name: 'Sonntag' })).toBeInTheDocument()

  const plans = within(screen.getByRole('region', { name: 'Trainingspläne' }))
  expect(plans.getByText('Seit 6. Jan. 2020')).toBeInTheDocument()
  expect(plans.getByText('Aktuell')).toBeInTheDocument()
  expect(plans.getByRole('button', { name: 'Neuer Plan' })).toBeInTheDocument()

  const volume = within(await screen.findByRole('region', { name: 'Wochenvolumen' }))
  expect(volume.getByRole('switch', { name: 'Sätze für mithelfende Muskeln halb zählen' })).not.toBeChecked()
  expect(volume.getByText('Geplante Sätze pro Muskelgruppe: 0 von 2 im Zielbereich 8–12.')).toBeInTheDocument()
  expect(volume.getByRole('group', { name: 'Triceps' })).toHaveTextContent('Von Dips 16.')
  const back = within(volume.getByRole('group', { name: 'Back' }))
  expect(back.getByText('Füge 4 Sätze von einer davon hinzu:')).toBeInTheDocument()
  const days = back.getByRole('combobox', { name: 'Tag für Pull-ups' })
  expect(
    within(days)
      .getAllByRole('option')
      .map((o) => o.textContent),
  ).toEqual(['Tag…', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'])
  expect(back.getByRole('button', { name: 'Pull-ups hinzufügen' })).toBeDisabled()
})

test('More → Exercises in German: the per-set choice, archiving, the groups, Add from library', async () => {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Chest' })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1] })
  await api.put('/api/training-activities/1').send({ activityCode: '02022', minutesPerSet: 3.5 })
  await api.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 1 }) // (used: archived, not deleted)
  setLanguage('de-DE')
  render(<ExercisesPage />)

  expect(await screen.findByRole('heading', { name: 'Übungen' })).toBeInTheDocument()
  const dips = within(await openExercise('Dips'))
  const perSet = dips.getByRole('combobox', { name: 'Pro Satz erfassen' })
  expect(within(perSet).getByRole('option', { name: 'Wdh. + kg' })).toBeInTheDocument()
  expect(dips.getByRole('switch', { name: 'Eigene Anstrengung (RPE)' })).toBeInTheDocument()
  expect(await dips.findByRole('textbox', { name: 'Minuten pro Satz' })).toHaveValue('3,5') // decimal comma
  expect(dips.getByRole('combobox', { name: 'Zählt als Aktivität' })).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'Muskelgruppen' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Chest löschen' })).toBeInTheDocument()

  await userEvent.click(dips.getByRole('button', { name: 'Archivieren' }))
  const dialog = within(screen.getByRole('alertdialog', { name: '„Dips“ archivieren?' }))
  await userEvent.click(dialog.getByRole('button', { name: 'Archivieren' }))
  const archive = within(await screen.findByRole('list', { name: 'Archivierte Übungen' }))
  expect(archive.getByRole('button', { name: 'Dips wiederherstellen' })).toBeInTheDocument()
  expect(screen.getByText('Noch keine Übungen. Füge gängige aus der Bibliothek hinzu oder gib unten einen Namen ein.')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Aus der Bibliothek' }))
  const library = within(await screen.findByRole('dialog', { name: 'Aus der Bibliothek hinzufügen' }))
  expect(library.getByRole('searchbox', { name: 'Übung suchen' })).toBeInTheDocument()
  expect(library.getByRole('button', { name: 'Alle' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.type(library.getByRole('searchbox', { name: 'Übung suchen' }), 'zzz')
  expect(library.getByText('Keine Übung in der Bibliothek passt.')).toBeInTheDocument()
})
