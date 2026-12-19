// More → Foods and the supplements (page and Today's card) in German: texts, decimal commas, plurals of the counted
// units, reminder times.
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { FoodsPage } from '../diary/FoodsPage.tsx'
import { SupplementsCard } from '../supplements/SupplementsCard.tsx'
import { SupplementsPage } from '../supplements/SupplementsPage.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { setLanguage } from './index.ts'

const oats = { name: 'Haferflocken', unit: 'g', nutrients: { kcal: 370, protein: 13, carbs: 59, fat: 7.5 }, portions: [{ name: 'Tasse', amount: 80 }] }

test('the own-food form in German: nutrient labels, decimal commas, the problem with a wrong number', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats)
  setLanguage('de-DE')
  render(<FoodsPage />)

  expect(screen.getByRole('tab', { name: 'Lebensmittel' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Kombis' })).toBeInTheDocument()
  const list = within(await screen.findByRole('list', { name: 'Deine Lebensmittel' }))
  expect(list.getByRole('listitem')).toHaveTextContent('Haferflocken370 kcal / 100 gEigenes')

  await userEvent.click(list.getByRole('button', { name: /Haferflocken/ }))
  const form = within(screen.getByRole('form', { name: 'Lebensmittel' }))
  expect(form.getByText('Pro 100 g')).toBeInTheDocument()
  expect(form.getByRole('textbox', { name: 'Eiweiß (g)' })).toHaveValue('13')
  expect(form.getByRole('textbox', { name: 'Fett (g)' })).toHaveValue('7,5')
  expect(form.getByRole('textbox', { name: 'davon Zucker (g)' })).toHaveAttribute('placeholder', 'unbekannt')
  expect(form.getByRole('textbox', { name: 'Ballaststoffe (g)' })).toBeInTheDocument()
  expect(form.getByRole('textbox', { name: 'Menge von Portion 1 (g)' })).toHaveValue('80')

  await userEvent.type(form.getByRole('textbox', { name: 'Salz (g)' }), 'viel')
  await userEvent.click(form.getByRole('button', { name: 'Speichern' }))
  expect(form.getByRole('alert')).toHaveTextContent('Salz (g): Gib eine Zahl ein.')

  // A decimal comma is taken.
  await userEvent.clear(form.getByRole('textbox', { name: 'Salz (g)' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Salz (g)' }), '0,05')
  await userEvent.click(form.getByRole('button', { name: 'Speichern' }))
  await screen.findByRole('list', { name: 'Deine Lebensmittel' })
  expect((await api.get('/api/your-foods')).body[0].nutrients.salt).toBe(0.05)
})

test('a recipe and a combo in German: amounts with a decimal comma, ingredient count, cooked weight', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats)
  await api.post('/api/recipes').send({ name: 'Porridge', servings: 2, ingredients: [{ foodId: 1, amount: 120, portionName: 'Tasse', portionCount: 1.5 }] })
  await api.post('/api/combos').send({ name: 'Frühstück', items: [{ foodId: 1, amount: 62.5 }] })
  setLanguage('de-DE')
  render(<FoodsPage />)

  await userEvent.click(screen.getByRole('tab', { name: 'Rezepte' }))
  const recipes = within(await screen.findByRole('list', { name: 'Rezepte' }))
  expect(recipes.getByRole('listitem')).toHaveTextContent('Porridge1 Zutat · 370 kcal / 100 g · Portion 60 g')
  await userEvent.click(recipes.getByRole('button', { name: /Porridge/ }))
  const ingredients = within(await screen.findByRole('region', { name: 'Zutaten' }))
  expect(ingredients.getByRole('textbox', { name: 'Menge von Haferflocken' })).toHaveValue('1,5')
  expect(ingredients.getByRole('listitem', { name: 'Haferflocken' })).toHaveTextContent('444 kcal · 120 g')
  expect(screen.getByRole('textbox', { name: 'Gewicht gekocht (g)' })).toHaveAttribute('placeholder', 'roh 120')
  expect(screen.getByRole('textbox', { name: 'Portionen' })).toHaveValue('2')
  expect(screen.getByText('pro Portion (60 g)')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Alle Rezepte' }))

  await userEvent.click(screen.getByRole('tab', { name: 'Kombis' }))
  const combos = within(await screen.findByRole('list', { name: 'Kombis' }))
  await userEvent.click(combos.getByRole('button', { name: /Frühstück/ }))
  const foods = within(await screen.findByRole('region', { name: 'Lebensmittel' }))
  expect(foods.getByRole('textbox', { name: 'Menge von Haferflocken' })).toHaveValue('62,5')
  expect(foods.getByRole('listitem', { name: 'Haferflocken' })).toHaveTextContent('231 kcal')
  expect(screen.getByRole('button', { name: 'Lebensmittel hinzufügen' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Archivieren/ })).toBeInTheDocument()
})

test('the supplements page in German: plurals of counted units, the reminder time, presets; 12 h in en-US', async () => {
  const api = startTestApi()
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule' })
  await api.put('/api/supplements/slots/any').send({ remindBy: '20:30' })
  setLanguage('de-DE')
  const { unmount } = render(<SupplementsPage />)

  expect(await screen.findByText(/^2 Kapseln · Erinnerung 20:30 · an 0 der letzten 28 Tage genommen$/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Supplement hinzufügen' }))
  await userEvent.click(screen.getByRole('button', { name: 'Kreatin' }))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Kreatin')
  expect(screen.getByRole('switch')).toBeChecked() // Kreatin holds water too
  expect(screen.getByRole('option', { name: 'Kapsel' })).toBeInTheDocument()
  expect(screen.getByRole('option', { name: 'IE' })).toHaveValue('IU') // stored as the English key
  expect(screen.getByText('Wie Kreatin gezählt wird')).toBeInTheDocument()
  unmount()

  setLanguage('en-US')
  render(<SupplementsPage />)
  expect(await screen.findByText(/^2 capsules · reminder 8:30\sPM · taken on 0 of the last 28 days$/)).toBeInTheDocument()
})

test("Today's supplements card in German: steps, amounts with grouping, 1 Kapsel / 2 Kapseln, creatine's stores", async () => {
  const api = startTestApi()
  await api.post('/api/supplements').send({ name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  await api.post('/api/supplements').send({ name: 'Vitamin D3', dose: 1000, unit: 'IU' })
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1 })
  await api.post('/api/supplements/1/period').send({ from: '2026-10-13', to: '2026-11-09' })
  setLanguage('de-DE')
  render(<SupplementsCard date="2026-11-10" save={async (request) => (await request, true)} onManage={() => {}} />)

  expect(await screen.findByText('0 von 3 vollständig')).toBeInTheDocument()
  expect(screen.getByText('2 Kapseln, 1 Kapsel pro Tippen')).toBeInTheDocument()
  expect(screen.getByText('1.000 IE')).toBeInTheDocument()
  expect(screen.getByLabelText('Speicher von Creatine')).toHaveTextContent('Speicher voll · ≈ 1,0 kg Wasser (von bis zu 1 kg)')

  await userEvent.click(screen.getByRole('button', { name: 'Omega-3: nicht genommen' }))
  expect(await screen.findByText('0 von 3 vollständig · 1 teilweise')).toBeInTheDocument()
  expect(screen.getByText('1 von 2 Kapseln · tippe für mehr')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Andere Menge von Vitamin D3' }))
  const field = screen.getByRole('textbox', { name: 'Menge von Vitamin D3 (IE)' })
  expect(field).toHaveValue('1000')
  await userEvent.clear(field)
  await userEvent.type(field, '1500,5')
  await userEvent.click(screen.getByRole('button', { name: 'Speichern' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Vitamin D3: genommen' }))
  expect(screen.getByText('1.500,5 IE (sonst 1.000 IE)')).toBeInTheDocument()
})
