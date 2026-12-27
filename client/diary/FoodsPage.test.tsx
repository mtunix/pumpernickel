import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { DataPage } from '../data/DataPage.tsx'
import { FoodsPage } from './FoodsPage.tsx'
import { MealNamesCard } from './MealNamesCard.tsx'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { startTestApi } from '../testing/test-api.ts'

const skyr = {
  name: 'Skyr natur',
  brand: 'Milbona',
  unit: 'g',
  nutrients: { kcal: 63, protein: 11, carbs: 4, fat: 0.2 },
  portions: [{ name: 'Becher', amount: 450 }],
  barcodes: ['4056489000000'],
}

const list = () => within(screen.getByRole('list', { name: 'Your foods' }))
const findList = async () => within(await screen.findByRole('list', { name: 'Your foods' }))

test('lists your own foods and copies; search folds umlauts', async () => {
  const api = startTestApi({ dbPath: await buildTestFoodsDb() })
  await api.post('/api/your-foods').send(skyr)
  await api.post('/api/your-foods').send({ name: 'Müsli Mix', unit: 'g', nutrients: { kcal: 380 } })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', refId: 'bls:F110100', amount: 150 })
  render(<FoodsPage />)

  const rows = await screen.findAllByRole('listitem')
  expect(rows.map((row) => row.textContent)).toEqual([
    'Apfel roh58 kcal / 100 g · logged 1×Copy',
    'Müsli Mix380 kcal / 100 gOwn',
    'Skyr naturMilbona · 63 kcal / 100 gOwn',
  ])
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search your foods' }), 'musli')
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
  expect(screen.getByText('Müsli Mix')).toBeInTheDocument()
})

test('edits a food: nutrients, portions, barcodes and favourite', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(skyr)
  render(<FoodsPage />)

  await userEvent.click(await screen.findByRole('button', { name: /Skyr natur/ }))
  const form = within(screen.getByRole('form', { name: 'Food' }))
  expect(form.getByRole('textbox', { name: 'Portion 1 name' })).toHaveValue('Becher')
  expect(form.getByRole('textbox', { name: 'Barcode 1' })).toHaveValue('4056489000000')
  const kcal = form.getByRole('textbox', { name: 'kcal' })
  await userEvent.clear(kcal)
  await userEvent.type(kcal, '65,5')
  await userEvent.type(form.getByRole('textbox', { name: 'Fibre (g)' }), '0')
  await userEvent.click(form.getByRole('button', { name: 'Remove portion 1' }))
  await userEvent.click(form.getByRole('button', { name: 'Add barcode' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Barcode 2' }), '20283360')
  await userEvent.click(form.getByRole('switch', { name: 'Favourite' }))
  await userEvent.click(form.getByRole('button', { name: 'Save' }))

  expect(await (await findList()).findByLabelText('Favourite')).toBeInTheDocument()
  const food = (await api.get('/api/your-foods/1')).body
  expect(food).toMatchObject({ favourite: true, portions: [], barcodes: ['4056489000000', '20283360'] })
  expect(food.nutrients).toMatchObject({ kcal: 65.5, fibre: 0, salt: null })
})

test('shows why a food cannot be saved', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(skyr)
  render(<FoodsPage />)

  await userEvent.click(await screen.findByRole('button', { name: 'New food' }))
  const form = within(screen.getByRole('form', { name: 'Food' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Name' }), 'Quark')
  await userEvent.type(form.getByRole('textbox', { name: 'kcal' }), '70')
  await userEvent.click(form.getByRole('button', { name: 'Add barcode' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Barcode 1' }), '4056489000000')
  await userEvent.click(form.getByRole('button', { name: 'Create' }))
  expect(await screen.findByText('Barcode 4056489000000 already belongs to Skyr natur.')).toBeInTheDocument()

  await userEvent.clear(form.getByRole('textbox', { name: 'Barcode 1' }))
  await userEvent.click(form.getByRole('button', { name: 'Create' }))
  expect(await (await findList()).findByText('Quark')).toBeInTheDocument()
})

test('a logged food is archived and restored; an unused one can be deleted', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(skyr)
  await api.post('/api/your-foods').send({ name: 'Quark', unit: 'g', nutrients: { kcal: 70 } })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, amount: 100 })
  render(<FoodsPage />)

  await userEvent.click(await screen.findByRole('button', { name: /Skyr natur/ }))
  expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
  await waitFor(() => expect(list().queryByText('Skyr natur')).not.toBeInTheDocument())
  expect(list().getByText('Quark')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('radio', { name: 'Archived' }))
  await userEvent.click(await (await findList()).findByRole('button', { name: /Skyr natur/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
  expect(await screen.findByText('No archived foods.')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('radio', { name: 'Active' }))
  await userEvent.click(await (await findList()).findByRole('button', { name: /Quark/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(screen.queryByText('Quark')).not.toBeInTheDocument())
  expect(list().getByText('Skyr natur')).toBeInTheDocument()
  expect((await api.get('/api/your-foods?archived=1')).body).toEqual([])
})

test('meal names can be changed', async () => {
  const api = startTestApi()
  render(<MealNamesCard />)
  const first = await screen.findByRole('textbox', { name: 'Name of meal 1' })
  expect(first).toHaveValue('Breakfast')
  expect(screen.getByRole('button', { name: 'Save meal names' })).toBeDisabled() // nothing changed yet
  await userEvent.clear(first)
  await userEvent.type(first, 'Frühstück')
  await userEvent.click(screen.getByRole('button', { name: 'Save meal names' }))
  expect(await screen.findByText('Saved.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save meal names' })).toBeDisabled()
  expect((await api.get('/api/meals')).body[0]).toEqual({ key: 'breakfast', name: 'Frühstück' })
})

test('meal names that could not be saved say why and keep what was typed', async () => {
  startTestApi()
  render(<MealNamesCard />)
  const first = await screen.findByRole('textbox', { name: 'Name of meal 1' })
  await userEvent.clear(first)
  await userEvent.type(first, 'Frühstück')
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  await userEvent.click(screen.getByRole('button', { name: 'Save meal names' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("You're offline. This needs a connection.")
  expect(screen.queryByText('Saved.')).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Name of meal 1' })).toHaveValue('Frühstück')
})

test('Data offers all exports as downloads', () => {
  startTestApi()
  render(<DataPage />)
  expect(screen.getByRole('link', { name: 'All data (JSON)' })).toHaveAttribute('href', '/api/export.json')
  expect(screen.getByRole('link', { name: 'Logged sets (CSV)' })).toHaveAttribute('href', '/api/export.csv')
  expect(screen.getByRole('link', { name: 'Food diary (CSV)' })).toHaveAttribute('href', '/api/export-diary.csv')
})
