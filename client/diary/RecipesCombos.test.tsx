import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { DiaryMeals } from './DiaryMeals.tsx'
import { FoodsPage } from './FoodsPage.tsx'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { startTestApi } from '../testing/test-api.ts'

let dbPath: string
beforeAll(async () => {
  dbPath = await buildTestFoodsDb()
})

const oats = { name: 'Haferflocken', unit: 'g', nutrients: { kcal: 370, protein: 13, carbs: 59, fat: 7 }, portions: [{ name: 'Tasse', amount: 80 }] }
const milk = { name: 'Milch', unit: 'ml', nutrients: { kcal: 47, protein: 3.4, carbs: 4.9, fat: 1.5 } }

/** Adds a food to the open recipe/combo editor: search, tap, (amount), Add. */
async function addItem(button: string, query: string, group: string, food: RegExp, amount?: string) {
  await userEvent.click(screen.getByRole('button', { name: button }))
  const picker = within(screen.getByRole('region', { name: button }))
  await userEvent.type(picker.getByRole('searchbox', { name: 'Search foods' }), query)
  await userEvent.click(within(await picker.findByRole('region', { name: group })).getByRole('button', { name: food }))
  const form = within(await picker.findByRole('form', { name: 'Amount' }))
  expect(form.queryByRole('radiogroup', { name: 'Meal' })).not.toBeInTheDocument()
  if (amount) {
    const field = form.getByRole('textbox', { name: /Amount|Number of portions/ })
    await userEvent.clear(field)
    await userEvent.type(field, amount)
  }
  await userEvent.click(form.getByRole('button', { name: 'Add' }))
}

test('a recipe: ingredients from your foods and the BLS, cooked weight and portions → per 100 g and per portion', async () => {
  const api = startTestApi({ dbPath })
  await api.post('/api/your-foods').send(oats)
  render(<FoodsPage />)
  await userEvent.click(screen.getByRole('tab', { name: 'Recipes' }))
  await userEvent.click(await screen.findByRole('button', { name: /New recipe/ }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Porridge mit Apfel')
  await addItem('Add ingredient', 'hafer', 'Yours', /Haferflocken/) // 1 Tasse, its portion
  await addItem('Add ingredient', 'apfel roh', 'Generic (BLS)', /Apfel roh/, '120')

  const ingredients = within(screen.getByRole('region', { name: 'Ingredients' }))
  expect(ingredients.getByRole('textbox', { name: 'Amount of Haferflocken' })).toHaveValue('1')
  await userEvent.clear(ingredients.getByRole('textbox', { name: 'Amount of Haferflocken' }))
  await userEvent.type(ingredients.getByRole('textbox', { name: 'Amount of Haferflocken' }), '1,5')
  expect(ingredients.getByRole('listitem', { name: 'Haferflocken' })).toHaveTextContent('444 kcal · 120 g')
  // 444 + 69.6 kcal in 240 g raw
  expect(screen.getByLabelText('Per 100 g')).toHaveTextContent('kcal214')
  await userEvent.type(screen.getByRole('textbox', { name: 'Cooked weight (g)' }), '400')
  await userEvent.type(screen.getByRole('textbox', { name: 'Portions' }), '2')
  expect(screen.getByLabelText('Per 100 g')).toHaveTextContent('kcal128')
  expect(screen.getByLabelText('Per portion')).toHaveTextContent('kcal257')
  expect(screen.getByText('per portion (200 g)')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Create recipe' }))

  const list = within(await screen.findByRole('list', { name: 'Recipes' }))
  expect(list.getByRole('button', { name: /Porridge mit Apfel/ })).toHaveTextContent('2 ingredients · 128 kcal / 100 g · portion 200 g')
  // it is a food: in the search, with its Portion
  const { body } = await api.get('/api/foods/search?q=porridge')
  expect(body.yours[0]).toMatchObject({ kind: 'recipe', portions: [{ name: 'Portion', amount: 200 }], nutrients: { kcal: 128.4 } })

  // a recipe can't be an ingredient
  await userEvent.click(screen.getByRole('button', { name: /New recipe/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Add ingredient' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'porridge')
  await userEvent.click(within(await screen.findByRole('region', { name: 'Yours' })).getByRole('button', { name: /Porridge/ }))
  expect(screen.getByRole('alert')).toHaveTextContent("A recipe can't be an ingredient.")
})

test('a recipe opened from the Foods list is changed in the recipe editor; logged entries keep their values', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats)
  await api.post('/api/recipes').send({ name: 'Hafer pur', ingredients: [{ foodId: 1, amount: 100 }] })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 2, amount: 100 })
  render(<FoodsPage />)
  await userEvent.click(await screen.findByRole('button', { name: /Hafer pur/ }))

  expect(await screen.findByRole('form', { name: 'Recipe' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Recipes' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument() // logged
  await userEvent.type(screen.getByRole('textbox', { name: 'Cooked weight (g)' }), '250')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/148 kcal \/ 100 g/)).toBeInTheDocument()
  expect((await api.get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(370)
})

test('the add sheet marks a recipe as one in the search, and a food of yours not', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats)
  await api.post('/api/recipes').send({ name: 'Haferbrei', servings: 1, ingredients: [{ foodId: 1, amount: 100 }] })
  render(<DiaryMeals date="2026-11-10" onChange={() => {}} />)
  await userEvent.click(within(await screen.findByRole('region', { name: 'Breakfast' })).getByRole('button', { name: 'Add to Breakfast' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Add to Breakfast' }))
  await userEvent.type(sheet.getByRole('searchbox', { name: 'Search foods' }), 'hafer')
  const yours = within(await sheet.findByRole('region', { name: 'Yours' }))
  const recipe = await yours.findByRole('button', { name: /Haferbrei/ })
  expect(within(recipe).getByLabelText('Recipe')).toBeInTheDocument()
  expect(recipe).toHaveTextContent('Recipe')
  expect(within(yours.getByRole('button', { name: /Haferflocken/ })).queryByLabelText('Recipe')).not.toBeInTheDocument()
})

test('save a meal as a combo on Today, then log it from the add sheet with one food left out and one changed', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats)
  await api.post('/api/your-foods').send(milk)
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, portionName: 'Tasse', portionCount: 1 })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 2, amount: 200 })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', quick: { name: 'Kaffee', nutrients: { kcal: 5 } } })
  render(<DiaryMeals date="2026-11-10" onChange={() => {}} />)

  const breakfast = within(await screen.findByRole('region', { name: 'Breakfast' }))
  await userEvent.click(await breakfast.findByRole('button', { name: 'Save as combo' }))
  const save = within(await screen.findByRole('dialog', { name: 'Save as combo' }))
  const name = save.getByRole('textbox', { name: 'Name' })
  expect(name).toHaveValue('Breakfast')
  await userEvent.clear(name)
  await userEvent.type(name, 'Müsli-Frühstück')
  await userEvent.click(save.getByRole('button', { name: 'Save combo' }))
  expect(await screen.findByText('Saved as combo "Müsli-Frühstück". It shows up in the add sheet.')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  // a new combo is suggested before typing; it is found by name too
  await userEvent.click(within(screen.getByRole('region', { name: 'Lunch' })).getByRole('button', { name: 'Add to Lunch' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Add to Lunch' }))
  const combos = within(await sheet.findByRole('region', { name: 'Combos' }))
  expect(combos.getByRole('button', { name: /Müsli-Frühstück/ })).toHaveTextContent('Haferflocken, Milch')
  await userEvent.type(sheet.getByRole('searchbox', { name: 'Search foods' }), 'musli')
  await userEvent.click(within(await sheet.findByRole('region', { name: 'Combos' })).getByRole('button', { name: /Müsli-Frühstück/ }))

  const step = within(await screen.findByRole('form', { name: 'Combo' }))
  expect(step.getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true')
  expect(step.getByLabelText('These foods')).toHaveTextContent('kcal390') // 296 + 94
  await userEvent.click(step.getByRole('checkbox', { name: 'Log Milch' }))
  const amount = step.getByRole('textbox', { name: 'Amount of Haferflocken' })
  expect(amount).toHaveValue('1') // 1 × Tasse
  await userEvent.clear(amount)
  await userEvent.type(amount, '0,5')
  expect(step.getByLabelText('These foods')).toHaveTextContent('kcal148')
  await userEvent.click(step.getByRole('button', { name: 'Add 1 food' }))

  const lunch = within(await screen.findByRole('region', { name: 'Lunch' }))
  expect(await lunch.findByText('Haferflocken')).toBeInTheDocument()
  expect(lunch.getByText('0.5 × Tasse · 40 g')).toBeInTheDocument()
  expect(lunch.queryByText('Milch')).not.toBeInTheDocument()
  expect((await api.get('/api/combos/1')).body).toMatchObject({ uses: 1 })
})

test('a combo made from scratch under More → Foods → Combos, made a favourite, deleted', async () => {
  startTestApi({ dbPath })
  render(<FoodsPage />)
  await userEvent.click(screen.getByRole('tab', { name: 'Combos' }))
  expect(await screen.findByText(/No combos yet/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /New combo/ }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Snack')
  await addItem('Add food', 'kern', 'Products in Germany', /Kernige Haferflocken/) // 1 portion (40 g)
  await addItem('Add food', 'apfel roh', 'Generic (BLS)', /Apfel roh/, '150')
  expect(screen.getByLabelText('Total')).toHaveTextContent('kcal236') // 149 + 87
  await userEvent.click(screen.getByRole('button', { name: 'Create combo' }))

  const list = within(await screen.findByRole('list', { name: 'Combos' }))
  await userEvent.click(list.getByRole('button', { name: /Snack/ }))
  await userEvent.click(screen.getByRole('switch', { name: 'Favourite' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await within(await screen.findByRole('list', { name: 'Combos' })).findByLabelText('Favourite')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: /Snack/ }))
  await userEvent.click(screen.getByRole('button', { name: /Delete/ }))
  await waitFor(() => expect(screen.getByText(/No combos yet/)).toBeInTheDocument())
})

test('a recipe used in a combo is archived and restored in its editor; an unused one can be deleted there', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats).expect(201)
  const ingredients = [{ foodId: 1, amount: 100 }]
  const used = (await api.post('/api/recipes').send({ name: 'Hafer pur', ingredients }).expect(201)).body
  await api.post('/api/recipes').send({ name: 'Haferbrei', ingredients }).expect(201)
  const items = [{ foodId: used.foodId, amount: 100 }]
  await api.post('/api/combos').send({ name: 'Morgens', items }).expect(201)
  render(<FoodsPage />)
  await userEvent.click(screen.getByRole('tab', { name: 'Recipes' }))

  await userEvent.click(await screen.findByRole('button', { name: /Hafer pur/ }))
  expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
  await waitFor(() => expect(screen.queryByText('Hafer pur')).not.toBeInTheDocument())
  expect(within(screen.getByRole('list', { name: 'Recipes' })).getByText('Haferbrei')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('radio', { name: 'Archived' }))
  await userEvent.click(await screen.findByRole('button', { name: /Hafer pur/ }))
  expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
  expect(await screen.findByText('No archived recipes.')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('radio', { name: 'Active' }))
  await userEvent.click(await screen.findByRole('button', { name: /Haferbrei/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(screen.queryByText('Haferbrei')).not.toBeInTheDocument())
  expect((await api.get('/api/recipes').expect(200)).body).toMatchObject([{ name: 'Hafer pur', archived: false, ingredients }])
  expect((await api.get('/api/recipes?archived=1').expect(200)).body).toEqual([])
})

test('a combo is archived and restored in its editor', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats).expect(201)
  const items = [{ foodId: 1, amount: 100 }]
  await api.post('/api/combos').send({ name: 'Morgens', items }).expect(201)
  render(<FoodsPage />)
  await userEvent.click(screen.getByRole('tab', { name: 'Combos' }))

  await userEvent.click(await screen.findByRole('button', { name: /Morgens/ }))
  expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
  expect(await screen.findByText(/No combos yet/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('radio', { name: 'Archived' }))
  await userEvent.click(await screen.findByRole('button', { name: /Morgens/ }))
  expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
  expect(await screen.findByText('No archived combos.')).toBeInTheDocument()
  expect((await api.get('/api/combos').expect(200)).body).toMatchObject([{ name: 'Morgens', archived: false, items }])
})

test('a recipe keeps the cooked weight and the portions typed while an ingredient is picked', async () => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats).expect(201)
  render(<FoodsPage />)
  await userEvent.click(screen.getByRole('tab', { name: 'Recipes' }))
  await userEvent.click(await screen.findByRole('button', { name: /New recipe/ }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Porridge')
  await userEvent.type(screen.getByRole('textbox', { name: 'Cooked weight (g)' }), '400')
  await userEvent.type(screen.getByRole('textbox', { name: 'Portions' }), '2')
  await addItem('Add ingredient', 'hafer', 'Yours', /Haferflocken/)
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Porridge')
  expect(screen.getByRole('textbox', { name: 'Cooked weight (g)' })).toHaveValue('400')
  expect(screen.getByRole('textbox', { name: 'Portions' })).toHaveValue('2')
})
