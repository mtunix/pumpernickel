// Imperial units on the pages: the setting in More → Settings and the setup, and values typed in lb, ft + in and oz
// stored as their exact metric values and shown as typed again.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { portionLabel } from '../diary/AmountStep.tsx'
import { App } from '../app/App.tsx'
import { FoodsPage } from '../diary/FoodsPage.tsx'
import { ProfilePage } from '../body/ProfilePage.tsx'
import { useWaist, WaistEntry } from '../body/WaistEntry.tsx'
import { WelcomePage } from '../setup/WelcomePage.tsx'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { personalKey } from './person.ts'
import { showTestPerson, startTestApi } from '../testing/test-api.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { TrainingPage } from '../training/TrainingPage.tsx'
import { detailsLabel, loadText, parseKg, recordGain, setLabel } from '../training/sets.ts'
import { getUnits, kgPerLb, setUnits } from './units.ts'

/** As Today has it, which loads the waist. */
const Waist = (props: { date: string; save: (request: Promise<unknown>) => Promise<boolean> }) => <WaistEntry {...props} waist={useWaist(props.date)} />

test('sets in lb: typed lb become exact kg, shown as lb again', () => {
  expect(parseKg('185', 'imperial')).toBe(185 * kgPerLb)
  expect(parseKg('47,5', 'imperial')).toBe(47.5 * kgPerLb)
  expect(parseKg('2300', 'imperial')).toBeUndefined() // over 1,000 kg
  expect(loadText(185 * kgPerLb, 'imperial')).toBe('185')
  expect(loadText(20, 'imperial')).toBe('44.09') // logged in kg before
  const set = (reps: number, lb: number) => ({ setNumber: 1, reps, weightKg: lb * kgPerLb, easierReps: null, timedReps: null })
  expect(detailsLabel([set(8, 45), { ...set(6, 50), setNumber: 2 }], 'reps', 'imperial')).toBe('8 × 45, 6 × 50 lb')
  expect(setLabel(set(5, 225), 'reps', 'imperial')).toBe('5 × 225 lb')
  expect(recordGain(set(5, 225), set(5, 205), 'reps', null, 'imperial')).toBe('+20 lb')
  expect(detailsLabel([set(8, 45)], 'reps')).toBe('8 × 20.41 kg') // metric unless asked
})

/** The test API with the setting saved as imperial, and the app showing it. */
async function imperialApi(foods = {}) {
  const api = startTestApi(foods)
  await api.put('/api/settings').send({ units: 'imperial' }).expect(200)
  setUnits('imperial')
  return api
}

test('More → Settings switches the units, saved for every phone, right above About', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  const me = await showTestPerson(api)
  window.history.replaceState(null, '', '/more')
  render(<App />)

  const entries = screen.getAllByRole('button').map((button) => button.textContent ?? '')
  const settingsAt = entries.findIndex((text) => text.startsWith('Settings'))
  expect(entries[settingsAt + 1]).toMatch(/^About/)
  await userEvent.click(screen.getByRole('button', { name: /^Settings/ }))
  expect(window.location.pathname).toBe('/more/settings')

  const units = within(await screen.findByRole('radiogroup', { name: 'Units' }))
  expect(units.getByRole('radio', { name: /^Metric/ })).toHaveAttribute('aria-checked', 'true')
  expect(units.getByRole('radio', { name: /^Metric/ })).toHaveTextContent('70 kg · 175 cm')
  expect(units.getByRole('radio', { name: /^Imperial/ })).toHaveTextContent('154 lb · 5′ 9″')
  await userEvent.click(units.getByRole('radio', { name: /^Imperial/ }))

  await waitFor(() => expect(units.getByRole('radio', { name: /^Imperial/ })).toHaveAttribute('aria-checked', 'true'))
  expect((await api.get('/api/settings')).body).toEqual({
    units: 'imperial',
    language: 'auto',
    theme: 'pumpernickel',
    restTimer: 'silent',
    secondarySets: 'full',
    equipment: null,
    waistEvery: 7,
  })
  expect(getUnits()).toBe('imperial')
  expect(localStorage.getItem(personalKey(me.id, 'units'))).toBe('imperial') // the next start (also offline) begins with it
})

test('a start asks the server again: units changed on another phone apply', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  await api.put('/api/settings').send({ units: 'imperial' })
  render(<App />)
  await waitFor(() => expect(getUnits()).toBe('imperial'))
})

test('a weigh-in in lb is stored as its exact kg and shows as typed', async () => {
  const api = await imperialApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)

  await userEvent.type(await screen.findByRole('textbox', { name: 'Weigh-in (lb)' }), '185')
  await userEvent.click(screen.getByRole('button', { name: /Weigh in/ }))

  expect(await screen.findByText('185.0 lb')).toBeInTheDocument() // the 7-day average of the one weigh-in
  expect(screen.getByRole('textbox', { name: 'Weigh-in (lb)' })).toHaveValue('185')
  const [weighIn] = (await api.get('/api/weights?from=2026-11-10&to=2026-11-10')).body.weighIns
  expect(weighIn.kg).toBe(185 * kgPerLb) // 83.91458845, not 83.9
})

test('the weigh-in field follows a change of units while it shows: never a number in lb under kg', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await api.put('/api/weights/2026-11-10').send({ kg: 80 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  expect(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('80')

  act(() => setUnits('imperial')) // as a start does when the server has imperial from another phone
  expect(screen.getByRole('textbox', { name: 'Weigh-in (lb)' })).toHaveValue('176.37') // 80 / 0.45359237
})

test('a weigh-in left as it shows in lb keeps its exact kg', async () => {
  const api = await imperialApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await api.put('/api/weights/2026-11-10').send({ kg: 84 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  const field = await screen.findByRole('textbox', { name: 'Weigh-in (lb)' })
  expect(field).toHaveValue('185.19') // read back: 84.0008 kg

  const sent = vi.spyOn(globalThis, 'fetch')
  await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  const saved = () => sent.mock.calls.find(([, init]) => init?.method === 'PUT')?.[1]?.body
  await waitFor(() => expect(saved()).toBeDefined())
  expect(JSON.parse(String(saved()))).toMatchObject({ kg: 84 })
})

test('a waist kept in the other unit can be saved again with the neck added, and keeps its exact cm', async () => {
  const api = startTestApi()
  const measure = async (date: string, neck: string) => {
    const { unmount } = render(<Waist date={date} save={(request) => request.then(() => true)} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Change waist' }))
    await userEvent.type(screen.getByRole('textbox', { name: /^Neck/ }), neck)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText(/^Neck/)
    unmount()
    return (await api.get(`/api/waist/${date}`)).body
  }
  await api.put('/api/waist/2026-11-10').send({ cm: 82.55 }) // 32.5 in, typed before the change to metric
  expect(await measure('2026-11-10', '38')).toMatchObject({ cm: 82.55, neckCm: 38 })

  await api.put('/api/settings').send({ units: 'imperial' })
  setUnits('imperial')
  await api.put('/api/waist/2026-11-11').send({ cm: 82 }) // shows as 32.28 in, which would be 81.99 cm
  expect(await measure('2026-11-11', '15')).toMatchObject({ cm: 82, neckCm: 38.1 })
})

test('a set in lb: last time, the next step and + in lb steps; stored as kg', async () => {
  const api = await imperialApi()
  await api.post('/api/groups').send({ name: 'Back' })
  await api.post('/api/exercises').send({ name: 'Rows', groupIds: [1] })
  await api.put('/api/exercises/1').send({ name: 'Rows', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '3', reps: '6–8', notes: '', optional: false })
  // Last Monday: 8 × 45 lb twice
  await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
  for (const set of [1, 2]) await api.put(`/api/days/2026-10-26/exercises/1/sets/${set}`).send({ reps: 8, weightKg: 45 * kgPerLb })
  render(<TrainingPage today="2026-11-02" />)

  const rows = within(await screen.findByRole('listitem', { name: 'Rows' }))
  expect(await rows.findByText('8, 8 × 45 lb')).toBeInTheDocument()
  expect(rows.getByLabelText('Next step')).toHaveTextContent('go up to 50 lb')
  const load = rows.getByRole('textbox', { name: 'lb of next set' })
  expect(load).toHaveValue('45')
  await userEvent.click(rows.getByRole('button', { name: 'More lb' })) // 5 lb from 20 lb on
  expect(load).toHaveValue('50')
  await userEvent.clear(load)
  await userEvent.type(load, '15')
  await userEvent.click(rows.getByRole('button', { name: 'More lb' })) // 1 lb below 20 lb
  expect(load).toHaveValue('16')
  await userEvent.click(rows.getByRole('button', { name: 'Use 50 lb' }))
  await userEvent.click(rows.getByRole('button', { name: 'Log set 1 · 8 × 50 lb' }))

  await vi.waitFor(async () => {
    const entry = (await api.get('/api/days/2026-11-02')).body.entries[0]
    expect(entry.details).toEqual([{ setNumber: 1, reps: 8, weightKg: 50 * kgPerLb, easierReps: null, timedReps: null, bands: null }])
  })
  expect(rows.getByText('8 × 50')).toBeInTheDocument() // the tile
})

test('the profile in feet and inches, lb and g/lb; values left as shown keep what is stored', async () => {
  const api = await imperialApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180, goal: 'cut', goalWeightKg: 75 })
  render(<ProfilePage today="2026-11-17" />)

  const feet = await screen.findByRole('textbox', { name: 'Height (ft)' })
  expect(feet).toHaveValue('5')
  expect(screen.getByRole('textbox', { name: 'Height (in)' })).toHaveValue('10.9') // 180 cm = 70.87 in
  expect(screen.getByRole('textbox', { name: 'Goal weight (lb)' })).toHaveValue('165.35')
  expect(screen.getByRole('textbox', { name: 'Protein (g/lb)' })).toHaveValue('0.91') // 2 g/kg
  await userEvent.clear(screen.getByRole('textbox', { name: 'Activity level (PAL)' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Activity level (PAL)' }), '1.5') // the converted ones left as shown
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('status')
  expect((await api.get('/api/profile')).body).toMatchObject({ pal: 1.5, heightCm: 180, goalWeightKg: 75, proteinPerKg: 2 })

  await userEvent.clear(screen.getByRole('textbox', { name: 'Height (in)' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Height (in)' }), '11')
  await userEvent.clear(screen.getByRole('textbox', { name: 'Goal weight (lb)' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Goal weight (lb)' }), '165')
  await userEvent.clear(screen.getByRole('textbox', { name: 'Protein (g/lb)' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Protein (g/lb)' }), '1')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(async () => expect((await api.get('/api/profile')).body.heightCm).toBeCloseTo(180.34, 10)) // 5′ 11″
  const profile = (await api.get('/api/profile')).body
  expect(profile.goalWeightKg).toBe(165 * kgPerLb)
  expect(profile.proteinPerKg).toBeCloseTo(1 / kgPerLb, 10)
})

test('food amounts in oz: typed in the add sheet, shown in the meal, changed in the entry sheet; stored as grams', async () => {
  const api = await imperialApi({ dbPath: await buildTestFoodsDb() })
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await api
    .post('/api/your-foods')
    .send({ name: 'Skyr', unit: 'g', nutrients: { kcal: 60, protein: 11, carbs: 4, fat: 0.2 }, portions: [{ name: 'Becher', amount: 450 }] })
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, portionName: 'Becher', portionCount: 1 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)

  // a portion stays by name, its weight in oz
  expect(await within(await screen.findByRole('region', { name: 'Breakfast' })).findByText('Becher (15.87 oz)')).toBeInTheDocument()

  await userEvent.click(within(screen.getByRole('region', { name: 'Lunch' })).getByRole('button', { name: 'Add to Lunch' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'apfel roh')
  await userEvent.click(within(await screen.findByRole('region', { name: 'Generic (BLS)' })).getByRole('button', { name: /Apfel roh/ }))
  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  const ounces = amount.getByRole('textbox', { name: 'Amount (oz)' })
  expect(ounces).toHaveValue('3.53') // 100 g, typed in oz
  expect(amount.getByRole('radio', { name: 'g' })).toBeInTheDocument() // grams can still be picked
  await userEvent.clear(ounces)
  await userEvent.type(ounces, '3')
  await userEvent.click(amount.getByRole('button', { name: 'Add' }))

  const lunch = within(await screen.findByRole('region', { name: 'Lunch' }))
  expect(await lunch.findByText('3 oz')).toBeInTheDocument()
  const entries = async () => (await api.get('/api/days/2026-11-10/diary')).body.meals.find((m: { key: string }) => m.key === 'lunch').entries
  expect((await entries())[0]).toMatchObject({ amount: 85.05, portionName: null }) // 3 × 28.3495 g, sent to 2 decimals

  await userEvent.click(lunch.getByRole('button', { name: /Apfel roh/ }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Change entry' }))
  const field = sheet.getByRole('textbox', { name: 'Amount (oz)' })
  expect(field).toHaveValue('3')
  await userEvent.clear(field)
  await userEvent.type(field, '4')
  await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
  expect(await within(await screen.findByRole('region', { name: 'Lunch' })).findByText('4 oz')).toBeInTheDocument()
  expect((await entries())[0].amount).toBe(113.4) // 4 × 28.3495 g
})

test('USDA portions ("1 cup, quartered or chopped") show their weight in oz, in the amount step and the meal', async () => {
  const api = await imperialApi({ dbPath: await buildTestFoodsDb('US'), envCountry: 'US' })
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  await userEvent.click(within(await screen.findByRole('region', { name: 'Lunch' })).getByRole('button', { name: 'Add to Lunch' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'apple raw')
  await userEvent.click(within(await screen.findByRole('region', { name: 'Generic (USDA)' })).getAllByRole('button')[0])
  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  const cup = amount.getByRole('radio', { name: '1 cup, quartered or chopped (4.41 oz)' }) // 125 g
  expect(amount.getByRole('radio', { name: '1 medium (3" dia) (6.42 oz)' })).toBeInTheDocument() // 182 g
  await userEvent.click(cup)
  await userEvent.click(amount.getByRole('button', { name: 'Add' }))
  expect(await within(await screen.findByRole('region', { name: 'Lunch' })).findByText('1 cup, quartered or chopped (4.41 oz)')).toBeInTheDocument()
})

test('a portion name that already has its weight is shown as it is', () => {
  expect(portionLabel({ name: '1 cup, chopped', amount: 160 }, 'g', 'metric')).toBe('1 cup, chopped (160 g)')
  expect(portionLabel({ name: '1 cup, chopped', amount: 160 }, 'g', 'imperial')).toBe('1 cup, chopped (5.64 oz)')
  for (const name of ['1 portion (40 g)', '250ml', '4 oz', '1 bottle (4.2 fl oz)', '1 l']) {
    expect(portionLabel({ name, amount: 40 }, 'g', 'imperial')).toBe(name)
  }
  expect(portionLabel({ name: '1 large', amount: 50 }, 'g', 'metric')).toBe('1 large (50 g)')
})

test('the one-tap button of a steady drink in fl oz logs the same amount', async () => {
  const api = await imperialApi()
  await api.post('/api/your-foods').send({ name: 'Kaffee', unit: 'ml', nutrients: { kcal: 2, protein: 0.1, carbs: 0.3, fat: 0 } })
  for (const day of ['2026-11-07', '2026-11-08', '2026-11-09'])
    await api.post(`/api/days/${day}/diary`).send({ meal: 'breakfast', foodId: 1, amount: 8 * 29.5735295625 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)

  await userEvent.click(await within(await screen.findByRole('region', { name: 'Breakfast' })).findByRole('button', { name: 'Add to Breakfast' }))
  const suggested = within(await screen.findByRole('region', { name: 'Suggested' }))
  await userEvent.click(await suggested.findByRole('button', { name: 'Add 8 fl oz Kaffee' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Added Kaffee, 8 fl oz.')
})

test('recipes and combos: amounts, cooked weight and portion in oz; left as shown they keep the stored grams', async () => {
  const api = await imperialApi()
  await api.post('/api/your-foods').send({ name: 'Haferflocken', unit: 'g', nutrients: { kcal: 370, protein: 13, carbs: 59, fat: 7 } })
  await api.post('/api/recipes').send({ name: 'Porridge', cookedWeight: 400, servings: 2, ingredients: [{ foodId: 1, amount: 100 }] })
  render(<FoodsPage />)
  await userEvent.click(await screen.findByRole('tab', { name: 'Recipes' }))
  expect(await screen.findByText(/portion 7.05 oz/)).toBeInTheDocument() // 200 g
  await userEvent.click(screen.getByRole('button', { name: /Porridge/ }))

  const ingredient = await screen.findByRole('textbox', { name: 'Amount of Haferflocken' })
  expect(ingredient).toHaveValue('3.53')
  expect(screen.getByRole('textbox', { name: 'Cooked weight (oz)' })).toHaveValue('14.11')
  expect(screen.getByText('per portion (7.05 oz)')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('button', { name: /New recipe/ })
  expect((await api.get('/api/recipes/2')).body).toMatchObject({ cookedWeight: 400, ingredients: [{ amount: 100 }] })

  await userEvent.click(screen.getByRole('button', { name: /Porridge/ }))
  await userEvent.clear(await screen.findByRole('textbox', { name: 'Amount of Haferflocken' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Amount of Haferflocken' }), '4')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('button', { name: /New recipe/ })
  expect((await api.get('/api/recipes/2')).body.ingredients[0].amount).toBeCloseTo(113.4, 2)
})

test('the setup asks for the units before the body, and the body is then asked in them', async () => {
  const api = startTestApi()
  render(<WelcomePage today="2026-12-16" />)

  await userEvent.click(within(await screen.findByRole('region', { name: 'Welcome' })).getByRole('button', { name: /Get started/ }))
  const uses = within(await screen.findByRole('region', { name: 'What is it for?' }))
  expect(uses.getByRole('radio', { name: /^Metric/ })).toHaveAttribute('aria-checked', 'true')
  await userEvent.click(uses.getByRole('radio', { name: /^Imperial/ }))
  await userEvent.click(uses.getByRole('button', { name: /Next/ }))

  const you = within(await screen.findByRole('region', { name: 'About you' }))
  const imperial = { units: 'imperial', language: 'auto', theme: 'pumpernickel', restTimer: 'silent', secondarySets: 'full', equipment: null, waistEvery: 7 }
  await waitFor(async () => expect((await api.get('/api/settings')).body).toEqual(imperial))
  expect(you.queryByRole('textbox', { name: 'Height (cm)' })).not.toBeInTheDocument()
  await userEvent.click(you.getByRole('radio', { name: 'Male' }))
  await userEvent.type(you.getByLabelText('Birth date'), '1990-01-01')
  await userEvent.type(you.getByRole('textbox', { name: 'Height (ft)' }), '5')
  await userEvent.type(you.getByRole('textbox', { name: 'Height (in)' }), '11')
  await userEvent.type(you.getByRole('textbox', { name: 'Weight today (lb)' }), '185')
  await userEvent.click(you.getByRole('radio', { name: /Mostly sitting/ }))
  await userEvent.click(you.getByRole('radio', { name: 'Keep' }))
  await userEvent.click(you.getByRole('button', { name: /Save/ }))

  await screen.findByRole('region', { name: 'Your target' })
  expect((await api.get('/api/profile')).body.heightCm).toBeCloseTo(180.34, 10)
  expect((await api.get('/api/weights?from=2026-12-16&to=2026-12-16')).body.weighIns).toEqual([{ date: '2026-12-16', kg: 185 * kgPerLb }])
})
