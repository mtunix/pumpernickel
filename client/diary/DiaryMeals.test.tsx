import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import type { FoodOptions } from '../../server/food-data/foods.routes.ts'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { startTestApi } from '../testing/test-api.ts'
import { holdRequests } from '../testing/test-requests.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { mealAt } from './meal-at.ts'

let dbPath: string
beforeAll(async () => {
  dbPath = await buildTestFoodsDb()
})

/** Profile and 80 kg all week: target 2,010 kcal on 10 Nov (see today/TodayOverview.test.tsx). */
async function seed(foods: FoodOptions = { dbPath }) {
  const api = startTestApi(foods)
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  for (let day = 3; day <= 9; day++) await api.put(`/api/weights/2026-11-0${day}`).send({ kg: 80 })
  return api
}

const skyr = {
  name: 'Skyr natur',
  unit: 'g',
  nutrients: { kcal: 60, protein: 11, carbs: 4, fat: 0.2 },
  portions: [{ name: 'Becher', amount: 450 }],
}

function renderToday() {
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
}

const meal = (name: string) => within(screen.getByRole('region', { name }))
const inMeal = async (name: string) => within(await screen.findByRole('region', { name }))

test('the common path: + on a meal, type, tap a product, confirm its serving; the numbers above follow', async () => {
  const api = await seed()
  renderToday()
  expect(await screen.findByText('2,010', { selector: 'p' })).toBeInTheDocument()

  await userEvent.click(meal('Breakfast').getByRole('button', { name: 'Add to Breakfast' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Add to Breakfast' }))
  await userEvent.type(sheet.getByRole('searchbox', { name: 'Search foods' }), 'kern')
  const germany = within(await sheet.findByRole('region', { name: 'Products in Germany' }))
  await userEvent.click(germany.getByRole('button', { name: /Kernige Haferflocken/ }))

  // The serving is preselected: 1 × 40 g = 149 kcal
  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  expect(amount.getByRole('textbox', { name: 'Number of portions' })).toHaveValue('1')
  expect(amount.getByRole('radio', { name: '1 portion (40 g)' })).toHaveAttribute('aria-checked', 'true')
  expect(amount.getByRole('radio', { name: 'Breakfast' })).toHaveAttribute('aria-checked', 'true')
  expect(amount.getByLabelText('This amount')).toHaveTextContent('kcal149Protein5.4 gCarbs23.5 gFat2.8 g')
  await userEvent.click(amount.getByRole('button', { name: 'Add' }))

  expect(await (await inMeal('Breakfast')).findByText('Kernige Haferflocken')).toBeInTheDocument()
  expect(meal('Breakfast').getByText('1 portion (40 g)')).toBeInTheDocument()
  expect(meal('Breakfast').getAllByText('P 5.4 · C 23.5 · F 2.8 g')).toHaveLength(2) // meal total and entry
  expect(meal('Breakfast').getAllByText('149 kcal')).toHaveLength(2) // meal total and entry
  expect(await screen.findByText('1,861', { selector: 'p' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  // it was copied into your foods
  expect((await api.get('/api/your-foods')).body[0]).toMatchObject({ kind: 'copy', refId: 'off:20283360' })
})

test('grams instead of a portion, another meal, and the amount of the last time', async () => {
  await seed()
  renderToday()

  await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: 'Add to Lunch' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'apfel roh')
  await userEvent.click(within(await screen.findByRole('region', { name: 'Generic (BLS)' })).getByRole('button', { name: /Apfel roh/ }))
  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  const grams = amount.getByRole('textbox', { name: 'Amount (g)' })
  expect(grams).toHaveValue('100') // BLS has no portions
  await userEvent.clear(grams)
  await userEvent.type(grams, '150')
  expect(amount.getByLabelText('This amount')).toHaveTextContent('kcal87')
  await userEvent.click(amount.getByRole('radio', { name: 'Snacks' }))
  await userEvent.click(amount.getByRole('button', { name: 'Add' }))
  expect(await (await inMeal('Snacks')).findByText('Apfel roh')).toBeInTheDocument()
  expect(meal('Snacks').getByText('150 g')).toBeInTheDocument()

  // Next time it is a suggestion, before typing, with the same amount
  await userEvent.click(meal('Lunch').getByRole('button', { name: 'Add to Lunch' }))
  const recent = within(await screen.findByRole('region', { name: 'Suggested' }))
  await userEvent.click(recent.getByRole('button', { name: /Apfel roh/ }))
  expect(await screen.findByRole('textbox', { name: 'Amount (g)' })).toHaveValue('150')
})

/** Kaffee 200 ml every morning and Hafer 450 g on most, the 4 days before 10 Nov. */
async function seedBreakfasts() {
  const api = await seed({})
  await api.post('/api/your-foods').send({ name: 'Kaffee', unit: 'ml', nutrients: { kcal: 20, protein: 1, carbs: 2, fat: 0.4 } })
  await api.post('/api/your-foods').send({ name: 'Hafer', unit: 'g', nutrients: { kcal: 120, protein: 5, carbs: 20, fat: 2 } })
  for (let day = 6; day <= 9; day++) {
    await api.post(`/api/days/2026-11-0${day}/diary`).send({ meal: 'breakfast', foodId: 1, amount: 200 })
    await api.post(`/api/days/2026-11-0${day}/diary`).send({ meal: 'breakfast', foodId: 2, amount: day === 7 ? 300 : 450 })
  }
  return api
}

test('the usual breakfast: logged together, the ones unticked left out', async () => {
  await seedBreakfasts()
  renderToday()

  await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
  const usual = within(await screen.findByRole('region', { name: 'Your usual Breakfast' }))
  expect(usual.getByText('200 ml')).toBeInTheDocument()
  expect(usual.getByText('450 g')).toBeInTheDocument()
  expect(usual.getByRole('button', { name: 'Log 2 foods · 580 kcal' })).toBeInTheDocument()
  await userEvent.click(usual.getByRole('checkbox', { name: 'Log Hafer' }))
  await userEvent.click(usual.getByRole('button', { name: 'Log 1 food · 40 kcal' }))

  expect(await (await inMeal('Breakfast')).findByText('Kaffee')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(meal('Breakfast').getByText('200 ml')).toBeInTheDocument()
  expect(meal('Breakfast').queryByText('Hafer')).not.toBeInTheDocument()
})

test('no usual card when a combo of just those foods is suggested', async () => {
  const api = await seedBreakfasts()
  await api
    .post('/api/combos')
    .send({
      name: 'Frühstück',
      favourite: true,
      items: [
        { foodId: 1, amount: 200 },
        { foodId: 2, amount: 450 },
      ],
    })
    .expect(201)
  renderToday()

  await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
  expect(await screen.findByRole('region', { name: 'Combos' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Suggested' })).toBeInTheDocument() // the suggestions are in
  expect(screen.queryByRole('region', { name: 'Your usual Breakfast' })).not.toBeInTheDocument()
})

test('+ on a food with a steady amount logs it at once; the sheet stays open for the next one', async () => {
  await seedBreakfasts()
  renderToday()

  await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
  const suggested = within(await screen.findByRole('region', { name: 'Suggested' }))
  // Hafer's last three were 300, 450, 450: no one-tap button; Kaffee was always 200 ml
  expect(suggested.queryByRole('button', { name: /^Add .* Hafer$/ })).not.toBeInTheDocument()
  await userEvent.click(suggested.getByRole('button', { name: 'Add 200 ml Kaffee' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Added Kaffee, 200 ml.')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  // Kaffee is in the meal now: not suggested again, and with one usual food left there is no usual card
  expect(within(screen.getByRole('region', { name: 'Suggested' })).queryByRole('button', { name: /Kaffee/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Your usual Breakfast' })).not.toBeInTheDocument()
  // tapping the food itself still asks how much, with the amount of the last time in this meal
  await userEvent.click(within(screen.getByRole('region', { name: 'Suggested' })).getByRole('button', { name: /^Hafer/ }))
  expect(await screen.findByRole('textbox', { name: 'Amount (g)' })).toHaveValue('450')
})

test('your foods come first; without the food database a calm hint says so', async () => {
  const api = await seed({})
  await api.post('/api/your-foods').send(skyr)
  await api.post('/api/your-foods').send({ name: 'Riegel', unit: 'g', nutrients: { kcal: 500, protein: 1, carbs: 1, fat: 1 } })
  renderToday()

  await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'skyr')
  expect(await screen.findByText(/^No food data yet: generic foods and products come with the food import/)).toHaveTextContent(
    'Until then your own foods, barcodes (looked up online) and quick add work.',
  )
  await userEvent.click(within(screen.getByRole('region', { name: 'Yours' })).getByRole('button', { name: /Skyr natur/ }))
  // own portions: the first one is preselected; switching to grams keeps the amount
  expect(await screen.findByRole('radio', { name: 'Becher (450 g)' })).toHaveAttribute('aria-checked', 'true')
  await userEvent.click(screen.getByRole('radio', { name: 'g' }))
  expect(screen.getByRole('textbox', { name: 'Amount (g)' })).toHaveValue('450')

  // a food whose kcal don't fit its macros gets a warning
  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.clear(screen.getByRole('searchbox', { name: 'Search foods' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'riegel')
  await userEvent.click(await screen.findByRole('button', { name: /Riegel/ }))
  expect(await screen.findByText(/The kcal don't match protein, carbs and fat/)).toBeInTheDocument()
})

test('a search that fails says so, without the foods of the search before', async () => {
  const api = await seed()
  await api.post('/api/your-foods').send(skyr)
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    url.includes('q=skyr%20mild') ? new Response(JSON.stringify({ error: 'Something went wrong.' }), { status: 500 }) : toApi(url, init),
  )
  renderToday()
  await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: 'Add to Lunch' }))
  const search = await screen.findByRole('searchbox', { name: 'Search foods' })
  await userEvent.type(search, 'skyr')
  expect(await screen.findByRole('button', { name: /^Skyr natur/ })).toBeInTheDocument()
  await userEvent.type(search, ' mild')
  expect(await screen.findByText("The search didn't answer. Check the connection and try again.")).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Skyr natur/ })).not.toBeInTheDocument()
})

test('"Other countries" is asked only when opened, each product with its countries', async () => {
  const calls: string[] = []
  const hit = {
    code: '8001',
    product_name: 'Pesto Genovese',
    countries: ['en:italy', 'en:san-marino'], // (the search's name for them; a product's own is countries_tags)
    nutriments: { 'energy-kcal_100g': 516, proteins_100g: 5, carbohydrates_100g: 6, fat_100g: 51 },
  }
  const fetch = (async (url: string) => {
    calls.push(url)
    return new Response(JSON.stringify(url.includes('/search?') ? { hits: [hit] } : { status: 1, product: hit }))
  }) as typeof globalThis.fetch
  await seed({ dbPath, fetch })
  renderToday()

  await userEvent.click(await (await inMeal('Dinner')).findByRole('button', { name: 'Add to Dinner' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'pesto')
  const others = within(await screen.findByRole('region', { name: 'Other countries' }))
  expect(calls).toEqual([])
  await userEvent.click(others.getByRole('button', { name: 'Other countries' }))
  const found = within(await others.findByRole('list', { name: 'Other countries found' }))
  expect(found.getByText('Italy, San Marino')).toBeInTheDocument()
  expect(calls).toHaveLength(1)

  await userEvent.click(found.getByRole('button', { name: /Pesto Genovese/ }))
  await userEvent.type(await screen.findByRole('textbox', { name: 'Amount (g)' }), '{Backspace}{Backspace}{Backspace}50')
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await (await inMeal('Dinner')).findByText('Pesto Genovese')).toBeInTheDocument()
  expect(meal('Dinner').getAllByText('258 kcal')).toHaveLength(2)
})

test('a live error in the other countries is a hint, not a failure; closed and opened again, it is asked again', async () => {
  let status = 503
  const fetch = (async () => new Response('{"hits":[]}', { status })) as typeof globalThis.fetch
  await seed({ dbPath, fetch })
  renderToday()
  await userEvent.click(await (await inMeal('Dinner')).findByRole('button', { name: 'Add to Dinner' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'pesto')
  const others = await screen.findByRole('button', { name: 'Other countries' })
  await userEvent.click(others)
  expect(await screen.findByText("Open Food Facts can't be reached right now. Try again later.")).toBeInTheDocument()

  status = 200
  await userEvent.dblClick(others)
  expect(await screen.findByText('Nothing found in other countries.')).toBeInTheDocument()
})

test('an entry can be changed (amount, portion, meal) and deleted', async () => {
  const api = await seed()
  await api.post('/api/your-foods').send(skyr)
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, amount: 200 })
  renderToday()

  await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: /Skyr natur/ }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Change entry' }))
  const grams = sheet.getByRole('textbox', { name: 'Amount (g)' })
  expect(grams).toHaveValue('200')
  await userEvent.clear(grams)
  await userEvent.type(grams, '300')
  await userEvent.click(sheet.getByRole('radio', { name: 'Dinner' }))
  await userEvent.click(sheet.getByRole('button', { name: 'Save' }))

  expect(await (await inMeal('Dinner')).findByText('300 g')).toBeInTheDocument()
  expect(meal('Dinner').getAllByText('180 kcal')).toHaveLength(2)
  expect(meal('Breakfast').queryByText('Skyr natur')).not.toBeInTheDocument()
  expect(await screen.findByText('1,830', { selector: 'p' })).toBeInTheDocument()

  await userEvent.click(meal('Dinner').getByRole('button', { name: /Skyr natur/ }))
  await userEvent.click(await screen.findByRole('radio', { name: 'Becher (450 g)' }))
  const count = screen.getByRole('textbox', { name: 'Number of portions' })
  await userEvent.clear(count)
  await userEvent.type(count, '1')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await (await inMeal('Dinner')).findByText('Becher (450 g)')).toBeInTheDocument()

  await userEvent.click(meal('Dinner').getByRole('button', { name: /Skyr natur/ }))
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(await screen.findByText('2,010', { selector: 'p' })).toBeInTheDocument()
  expect(meal('Dinner').queryByText('Skyr natur')).not.toBeInTheDocument()
})

test('quick add: name and kcal, macros optional; it can be changed later', async () => {
  await seed()
  renderToday()

  await userEvent.click(await (await inMeal('Snacks')).findByRole('button', { name: 'Add to Snacks' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Quick add' }))
  const form = within(await screen.findByRole('form', { name: 'Quick add' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Name' }), 'Kuchen bei Oma')
  await userEvent.type(form.getByRole('textbox', { name: 'kcal' }), '350')
  await userEvent.type(form.getByRole('textbox', { name: 'Protein (g)' }), '5,5')
  await userEvent.click(form.getByRole('button', { name: 'Add' }))

  expect(await (await inMeal('Snacks')).findByText('Kuchen bei Oma')).toBeInTheDocument()
  expect(meal('Snacks').getByText('Quick add')).toBeInTheDocument()
  expect(meal('Snacks').getAllByText('P 5.5 · C – · F – g')).toHaveLength(1) // the entry; the meal counts unknown as 0
  expect(meal('Snacks').getByText('P 5.5 · C 0 · F 0 g')).toBeInTheDocument()
  expect(await screen.findByText('1,660', { selector: 'p' })).toBeInTheDocument()

  await userEvent.click(meal('Snacks').getByRole('button', { name: /Kuchen bei Oma/ }))
  const kcal = await screen.findByRole('textbox', { name: 'kcal' })
  await userEvent.clear(kcal)
  await userEvent.type(kcal, '400')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('1,610', { selector: 'p' })).toBeInTheDocument()
})

test('quick add with only macros: the kcal are counted from them', async () => {
  await seed()
  renderToday()

  await userEvent.click(await (await inMeal('Snacks')).findByRole('button', { name: 'Add to Snacks' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Quick add' }))
  const form = within(await screen.findByRole('form', { name: 'Quick add' }))
  expect(form.getByText(/nothing is saved to your foods/)).toBeInTheDocument()
  await userEvent.type(form.getByRole('textbox', { name: 'Name' }), 'Pizza auswärts')
  await userEvent.type(form.getByRole('textbox', { name: 'Protein (g)' }), '40')
  await userEvent.type(form.getByRole('textbox', { name: 'Carbs (g)' }), '120')
  await userEvent.type(form.getByRole('textbox', { name: 'Fat (g)' }), '30')
  await userEvent.type(form.getByRole('textbox', { name: 'of which sugar (g)' }), '12')
  await userEvent.type(form.getByRole('textbox', { name: 'of which saturated (g)' }), '11,5')
  await userEvent.type(form.getByRole('textbox', { name: 'Fibre (g)' }), '9')
  await userEvent.type(form.getByRole('textbox', { name: 'Salt (g)' }), '4')
  expect(form.getByText('≈ 910 kcal from macros')).toBeInTheDocument()
  await userEvent.click(form.getByRole('button', { name: 'Add' }))

  expect(await (await inMeal('Snacks')).findByText('Pizza auswärts')).toBeInTheDocument()
  expect(await screen.findByText('1,100', { selector: 'p' })).toBeInTheDocument()

  await userEvent.click(meal('Snacks').getByRole('button', { name: /Pizza auswärts/ }))
  const edit = within(await screen.findByRole('form', { name: 'Quick add' }))
  expect(edit.getByRole('textbox', { name: 'kcal' })).toHaveValue('910')
  expect(edit.getByRole('textbox', { name: 'of which saturated (g)' })).toHaveValue('11.5')
  expect(edit.getByRole('textbox', { name: 'Fibre (g)' })).toHaveValue('9')
  expect(edit.getByRole('textbox', { name: 'Salt (g)' })).toHaveValue('4')
})

test('create a food from its label with a portion and a barcode, then log it', async () => {
  const api = await seed()
  renderToday()

  await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'Hüttenkäse')
  await userEvent.click(screen.getByRole('button', { name: 'Create food' }))
  const form = within(await screen.findByRole('form', { name: 'Food' }))
  expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Hüttenkäse') // from the search
  await userEvent.type(form.getByRole('textbox', { name: 'kcal' }), '98')
  await userEvent.type(form.getByRole('textbox', { name: 'Protein (g)' }), '12,6')
  await userEvent.click(form.getByRole('button', { name: 'Add portion' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Portion 1 name' }), 'Becher')
  await userEvent.type(form.getByRole('textbox', { name: 'Portion 1 amount (g)' }), '200')
  await userEvent.click(form.getByRole('button', { name: 'Add barcode' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Barcode 1' }), '4001234567890')
  await userEvent.click(form.getByRole('button', { name: 'Create and continue' }))

  expect(await screen.findByRole('radio', { name: 'Becher (200 g)' })).toHaveAttribute('aria-checked', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await (await inMeal('Breakfast')).findByText('Hüttenkäse')).toBeInTheDocument()
  expect(meal('Breakfast').getAllByText('196 kcal')).toHaveLength(2)
  expect((await api.get('/api/foods/barcode/4001234567890')).body).toMatchObject({ name: 'Hüttenkäse', source: 'own' })
})

test('Create food left with Back before it is saved: the food is there, and what is typed since stays', async () => {
  const api = await seed()
  renderToday()
  await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: 'Add to Lunch' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Create food' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Protein-Riegel')
  await userEvent.type(screen.getByRole('textbox', { name: 'kcal' }), '350')
  const saving = holdRequests((request) => request === 'POST /api/your-foods')
  await userEvent.click(screen.getByRole('button', { name: 'Create and continue' }))
  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: 'Quick add' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Pizza')

  await saving.release()
  expect(screen.getByDisplayValue('Pizza')).toBeInTheDocument()
  expect((await api.get('/api/your-foods?q=Protein')).body).toHaveLength(1)
})

test('opened to add food, the sheet is open for the meal of the hour', async () => {
  await seed()
  const onAddOpened = vi.fn()
  render(<TodayOverview today="2026-11-10" addFood onAddOpened={onAddOpened} onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  const names = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' }
  const name = names[mealAt(new Date().getHours())]
  expect(await screen.findByRole('dialog', { name: `Add to ${name}` })).toBeInTheDocument()
  expect(onAddOpened).toHaveBeenCalled()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test.each([
  [3, 'snacks'],
  [4, 'breakfast'],
  [10, 'breakfast'],
  [11, 'lunch'],
  [14, 'lunch'],
  [15, 'snacks'],
  [17, 'dinner'],
  [21, 'dinner'],
  [22, 'snacks'],
])('at %i:00 the meal is %s', (hour, meal) => expect(mealAt(hour)).toBe(meal))

test('nothing is offered to copy while yesterday has nothing', async () => {
  await seed()
  renderToday()
  expect(await (await inMeal('Lunch')).findByRole('button', { name: 'Add to Lunch' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /from yesterday$/ })).not.toBeInTheDocument()
})

test('copies a meal or the whole day from yesterday; says when there is nothing any more', async () => {
  const api = await seed()
  await api.post('/api/days/2026-11-09/diary').send({ meal: 'breakfast', quick: { name: 'Müsli', nutrients: { kcal: 400 } } })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'dinner', quick: { name: 'Pasta', nutrients: { kcal: 700 } } })
  const soup = await api.post('/api/days/2026-11-09/diary').send({ meal: 'lunch', quick: { name: 'Soup', nutrients: { kcal: 300 } } })
  renderToday()
  await (await inMeal('Lunch')).findByRole('button', { name: 'Copy from yesterday' })
  await api.delete(`/api/diary/${soup.body.id}`).send({}) // (on another device meanwhile)

  await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: 'Copy from yesterday' }))
  expect(await screen.findByText('Nothing was logged in Lunch yesterday.')).toBeInTheDocument()
  expect(meal('Snacks').queryByRole('button', { name: 'Copy from yesterday' })).not.toBeInTheDocument() // (never had anything)

  await userEvent.click(meal('Breakfast').getByRole('button', { name: 'Copy from yesterday' }))
  expect(await (await inMeal('Breakfast')).findByText('Müsli')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Copy whole day from yesterday' })).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(await screen.findByRole('heading', { name: 'Wednesday 11 November' })).toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button', { name: 'Copy whole day from yesterday' }))
  expect(await (await inMeal('Dinner')).findByText('Pasta')).toBeInTheDocument()
  expect(meal('Breakfast').getByText('Müsli')).toBeInTheDocument()
})

test('the day can be marked complete', async () => {
  const api = await seed()
  renderToday()

  const complete = await screen.findByRole('switch', { name: 'Day complete' })
  expect(complete).not.toBeChecked()
  await userEvent.click(complete)
  expect(await screen.findByRole('switch', { name: 'Day complete', checked: true })).toBeInTheDocument()
  expect((await api.get('/api/days/2026-11-10/status')).body.complete).toBe(true)

  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(await screen.findByRole('switch', { name: 'Day complete', checked: false })).toBeInTheDocument()
})

test('meals show their changed names', async () => {
  const api = await seed()
  await api.put('/api/meals').send([{ key: 'breakfast', name: 'Frühstück' }])
  renderToday()
  expect(await screen.findByRole('region', { name: 'Frühstück' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add to Frühstück' })).toBeInTheDocument()
})

test('a double tap on Add logs the food once', async () => {
  const api = await seed()
  renderToday()
  await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: 'Add to Lunch' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'apfel roh')
  await userEvent.click(within(await screen.findByRole('region', { name: 'Generic (BLS)' })).getByRole('button', { name: /Apfel roh/ }))
  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  await userEvent.dblClick(amount.getByRole('button', { name: 'Add' }))
  expect(await (await inMeal('Lunch')).findByText('Apfel roh')).toBeInTheDocument()
  const { body } = await api.get('/api/days/2026-11-10/diary')
  expect(body.meals.find((m: { key: string }) => m.key === 'lunch').entries).toHaveLength(1)
})

describe('a double tap', () => {
  const entries = async (api: Awaited<ReturnType<typeof seed>>) =>
    (await api.get('/api/days/2026-11-10/diary')).body.meals.flatMap((m: { entries: { name: string }[] }) => m.entries.map((entry) => entry.name))

  test('on the + of a steady food logs it once; the next food tapped before it is saved is logged too', async () => {
    const api = await seed()
    await api.post('/api/your-foods').send(skyr)
    await api.post('/api/your-foods').send({ ...skyr, name: 'Banane', portions: [] })
    for (const day of ['07', '08', '09'])
      for (const foodId of [1, 2]) await api.post(`/api/days/2026-11-${day}/diary`).send({ meal: 'breakfast', foodId, amount: 200 })
    renderToday()
    await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
    const next = await screen.findByRole('button', { name: 'Add 200 g Banane' })
    const saving = holdRequests((request) => request === 'POST /api/days/2026-11-10/diary')
    await userEvent.dblClick(screen.getByRole('button', { name: 'Add 200 g Skyr natur' }))
    await userEvent.click(next)
    await saving.release()
    await saving.release()
    expect((await entries(api)).sort()).toEqual(['Banane', 'Skyr natur'])
  })

  test('is no other thing: the same food tapped in the next meal is logged there too, and said there', async () => {
    const api = await seed()
    await api.post('/api/your-foods').send(skyr)
    for (const day of ['07', '08', '09'])
      for (const meal of ['breakfast', 'lunch']) await api.post(`/api/days/2026-11-${day}/diary`).send({ meal, foodId: 1, amount: 200 })
    renderToday()
    const saving = holdRequests((request) => request === 'POST /api/days/2026-11-10/diary')
    const plus = () => screen.findByRole('button', { name: 'Add 200 g Skyr natur' })
    await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Add to Breakfast' }))
    await userEvent.click(await plus())
    await userEvent.keyboard('{Escape}')
    await userEvent.click(meal('Lunch').getByRole('button', { name: 'Add to Lunch' }))
    await userEvent.click(await plus())
    await saving.release()
    expect(await plus()).toBeInTheDocument() // (added to breakfast: lunch still waits)
    await saving.release()
    expect(screen.queryByRole('button', { name: 'Add 200 g Skyr natur' })).not.toBeInTheDocument()
    expect(await entries(api)).toEqual(['Skyr natur', 'Skyr natur'])
  })

  test('is no other thing: a second meal is copied from yesterday while the first is on its way', async () => {
    const api = await seed()
    for (const [meal, name] of Object.entries({ breakfast: 'Oats', lunch: 'Riegel' }))
      await api.post('/api/days/2026-11-09/diary').send({ meal, quick: { name, nutrients: { kcal: 200 } } })
    renderToday()
    await inMeal('Lunch')
    const copying = holdRequests((request) => request === 'POST /api/days/2026-11-10/diary/copy')
    const copy = (name: string) => meal(name).getByRole('button', { name: 'Copy from yesterday' })
    await userEvent.click(copy('Breakfast'))
    await userEvent.click(copy('Lunch'))
    expect(screen.getByRole('button', { name: 'Copy whole day from yesterday' })).toBeDisabled() // (it holds both)
    await copying.release()
    await copying.release()
    expect(await entries(api)).toEqual(['Oats', 'Riegel'])
  })

  test('on "Copy from yesterday" copies the meal once', async () => {
    const api = await seed()
    await api.post('/api/days/2026-11-09/diary').send({ meal: 'lunch', quick: { name: 'Riegel', nutrients: { kcal: 200 } } })
    renderToday()
    await userEvent.dblClick(await (await inMeal('Lunch')).findByRole('button', { name: 'Copy from yesterday' }))
    expect(await (await inMeal('Lunch')).findByText('Riegel')).toBeInTheDocument()
    expect(await entries(api)).toEqual(['Riegel'])
  })

  test('on "Save combo" saves one combo', async () => {
    const api = await seed()
    await api.post('/api/your-foods').send(skyr)
    await api.post('/api/days/2026-11-10/diary').send({ meal: 'lunch', foodId: 1, amount: 200 })
    renderToday()
    await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: 'Save as combo' }))
    await userEvent.dblClick(within(await screen.findByRole('form', { name: 'Save as combo' })).getByRole('button', { name: 'Save combo' }))
    expect(await screen.findByText('Saved as combo "Lunch". It shows up in the add sheet.')).toBeInTheDocument()
    expect((await api.get('/api/combos')).body).toHaveLength(1)
  })
})

describe('a sheet closed while its save is on the way, and another opened: the answer leaves that one alone', () => {
  test('an entry', async () => {
    const api = await seed()
    for (const name of ['Riegel', 'Pizza']) await api.post('/api/days/2026-11-10/diary').send({ meal: 'lunch', quick: { name, nutrients: { kcal: 200 } } })
    renderToday()
    await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: /Riegel/ }))
    const saving = holdRequests((request) => request.startsWith('PUT /api/diary/'))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(meal('Lunch').getByRole('button', { name: /Pizza/ }))
    const name = await screen.findByDisplayValue('Pizza')
    await userEvent.type(name, ' Funghi')
    await saving.release()
    expect(name).toHaveValue('Pizza Funghi')
    expect(name).toBeInTheDocument()
  })

  test('a combo, which is saved without waiting for the first', async () => {
    const api = await seed()
    await api.post('/api/your-foods').send(skyr)
    for (const meal of ['breakfast', 'lunch']) await api.post('/api/days/2026-11-10/diary').send({ meal, foodId: 1, amount: 200 })
    renderToday()
    const saving = holdRequests((request) => request === 'POST /api/combos')
    await userEvent.click(await (await inMeal('Breakfast')).findByRole('button', { name: 'Save as combo' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save combo' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(meal('Lunch').getByRole('button', { name: 'Save as combo' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Save as combo' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Save combo' }))
    await saving.release()
    expect(sheet.getByRole('textbox', { name: 'Name' })).toBeInTheDocument()
    await saving.release()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await api.get('/api/combos')).body.map((combo: { name: string }) => combo.name).sort()).toEqual(['Breakfast', 'Lunch'])
  })
})

test('the change sheet takes the focus (not left on the entry behind it), without focusing a field', async () => {
  const api = await seed()
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'lunch', quick: { name: 'Riegel', nutrients: { kcal: 200 } } })
  renderToday()
  await userEvent.click(await (await inMeal('Lunch')).findByRole('button', { name: /Riegel/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Change entry' })
  await vi.waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement))
  expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement)
})
