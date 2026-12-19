// The Today screen and adding food in German: texts, German number grouping ("2.010") and the decimal comma, also typed.
// Meal and country names come from the server, which is still English in this branch: not asserted on.
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { startTestApi } from '../testing/test-api.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { setLanguage } from './index.ts'

let dbPath: string
beforeAll(async () => {
  dbPath = await buildTestFoodsDb()
})

/** Profile and 80 kg all week: target 2,010 kcal on 10 Nov (see today/TodayOverview.test.tsx). */
async function seed() {
  const api = startTestApi({ dbPath })
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  for (let day = 3; day <= 9; day++) await api.put(`/api/weights/2026-11-0${day}`).send({ kg: 80 })
  return api
}

function renderToday() {
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
}

test('the numbers in German: kcal left grouped, macros, the details, the weight with a decimal comma', async () => {
  const api = await seed()
  setLanguage('de-DE')
  renderToday()

  expect(await screen.findByText('kcal übrig heute')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Dienstag, 10. November' })).toBeInTheDocument()
  expect(screen.getByText('2.010', { selector: 'p' })).toBeInTheDocument()
  expect(screen.getByLabelText('Diese Woche')).toHaveTextContent('14.070 kcal übrig diese Woche · 0 von 14.070')
  for (const macro of ['Eiweiß', 'Kohlenhydrate', 'Fett']) expect(screen.getByRole('progressbar', { name: macro })).toBeInTheDocument()
  expect(screen.getByText('0 / 160 g')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Details anzeigen' }))
  expect(screen.getByText('Grundumsatz 1.750 × 1,4 = 2.450 − 440 Defizit')).toBeInTheDocument()
  const nutrients = screen.getByLabelText('Nährwerte')
  expect(nutrients).toHaveTextContent('Ballaststoffe0 / ≥ 30 g')
  expect(nutrients).toHaveTextContent('Ges. Fettsäuren0 / ≤ 22 g')

  // The 7-day average, and a weigh-in typed with a comma
  expect(screen.getByText('80,0 kg')).toBeInTheDocument()
  expect(screen.getByText('7-Tage-Schnitt')).toBeInTheDocument()
  await userEvent.type(screen.getByRole('textbox', { name: 'Gewicht (kg)' }), '80,6')
  await userEvent.click(screen.getByRole('button', { name: 'Eintragen' }))
  expect(await screen.findByRole('button', { name: 'Ändern' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Gewicht (kg)' })).toHaveValue('80,6')
  expect((await api.get('/api/energy/2026-11-10')).body.weight.weighIn).toBe(80.6)
  expect(screen.getByRole('group', { name: 'Taille' })).toHaveTextContent('Taille: noch nicht gemessen')
  expect(screen.getByRole('button', { name: 'Heutiges Training' })).toBeInTheDocument()
})

test('adding food in German: search, an amount with a decimal comma, added', async () => {
  const api = await seed()
  setLanguage('de-DE')
  renderToday()

  const meals = within(await screen.findByRole('region', { name: 'Mahlzeiten' }))
  const [addToBreakfast] = await meals.findAllByRole('button', { name: /^Zu .+ hinzufügen$/ })
  await userEvent.click(addToBreakfast)
  const sheet = within(await screen.findByRole('dialog', { name: /^Zu .+ hinzufügen$/ }))
  expect(sheet.getByRole('button', { name: 'Schnelleintrag' })).toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Lebensmittel anlegen' })).toBeInTheDocument()

  await userEvent.type(sheet.getByRole('searchbox', { name: 'Lebensmittel suchen' }), 'apfel roh')
  await userEvent.click(within(await sheet.findByRole('region', { name: 'Allgemein (BLS)' })).getByRole('button', { name: /Apfel roh/ }))

  const amount = within(await screen.findByRole('form', { name: 'Menge' }))
  const grams = amount.getByRole('textbox', { name: 'Menge (g)' })
  expect(grams).toHaveValue('100')
  await userEvent.clear(grams)
  await userEvent.type(grams, '150,5')
  expect(amount.getByLabelText('Diese Menge')).toHaveTextContent(/^kcal87Eiweiß[\d,]+ gKohlenhydrate[\d,]+ gFett[\d,]+ g$/)
  await userEvent.click(amount.getByRole('button', { name: 'Hinzufügen' }))

  expect(await meals.findByText('Apfel roh')).toBeInTheDocument()
  expect(meals.getByText('150,5 g')).toBeInTheDocument()
  expect(meals.getAllByText(/^E [\d,]+ · K [\d,]+ · F [\d,]+ g$/)).toHaveLength(2) // meal total and entry
  expect(screen.getByRole('switch', { name: 'Tag vollständig' })).toBeInTheDocument()
  const [entry] = (await api.get('/api/days/2026-11-10/diary')).body.meals[0].entries
  expect(entry).toMatchObject({ name: 'Apfel roh', amount: 150.5 })
})
