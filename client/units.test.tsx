// Imperial units on the pages: the setting in More → Settings and the setup, and values typed in lb, ft + in and oz
// stored as their exact metric values and shown as typed again.
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { App } from './App.tsx'
import { ProfilePage } from './ProfilePage.tsx'
import { WelcomePage } from './setup/WelcomePage.tsx'
import { buildTestFoodsDb } from './test-foods.ts'
import { startTestApi } from './test-api.ts'
import { TodayOverview } from './TodayOverview.tsx'
import { TodayPage } from './TodayPage.tsx'
import { detailsLabel, loadText, parseKg, recordGain, setLabel } from './sets.ts'
import { getUnits, kgPerLb, setUnits } from './units.ts'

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
  expect((await api.get('/api/settings')).body).toEqual({ units: 'imperial' })
  expect(getUnits()).toBe('imperial')
  expect(localStorage.getItem('units')).toBe('imperial') // the next start (also offline) begins with it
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

test('a set in lb: last time, the next step and + in lb steps; stored as kg', async () => {
  const api = await imperialApi()
  await api.post('/api/groups').send({ name: 'Back' })
  await api.post('/api/exercises').send({ name: 'Rows', groupIds: [1] })
  await api.put('/api/exercises/1').send({ name: 'Rows', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
  await api.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '3', reps: '6–8', notes: '', optional: false })
  // Last Monday: 8 × 45 lb twice
  await api.put('/api/days/2026-10-26/exercises/1').send({ setsDone: 2 })
  for (const set of [1, 2]) await api.put(`/api/days/2026-10-26/exercises/1/sets/${set}`).send({ reps: 8, weightKg: 45 * kgPerLb })
  render(<TodayPage today="2026-11-02" />)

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
    expect(entry.details).toEqual([{ setNumber: 1, reps: 8, weightKg: 50 * kgPerLb, easierReps: null, timedReps: null }])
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
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('status')
  expect((await api.get('/api/profile')).body).toMatchObject({ heightCm: 180, goalWeightKg: 75, proteinPerKg: 2 })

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

test('an amount in oz in the add sheet is logged as grams', async () => {
  const api = await imperialApi({ dbPath: await buildTestFoodsDb() })
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)

  await userEvent.click(within(await screen.findByRole('region', { name: 'Lunch' })).getByRole('button', { name: 'Add to Lunch' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search foods' }), 'apfel roh')
  await userEvent.click(within(await screen.findByRole('region', { name: 'Generic (BLS)' })).getByRole('button', { name: /Apfel roh/ }))
  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  expect(amount.getByRole('textbox', { name: 'Amount (g)' })).toHaveValue('100') // the default stays grams
  await userEvent.click(amount.getByRole('radio', { name: 'oz' }))
  const ounces = amount.getByRole('textbox', { name: 'Amount (oz)' })
  expect(ounces).toHaveValue('3.53') // the same 100 g
  await userEvent.clear(ounces)
  await userEvent.type(ounces, '3')
  expect(amount.getByText('oz = 85 g')).toBeInTheDocument()
  await userEvent.click(amount.getByRole('button', { name: 'Add' }))

  expect(await within(await screen.findByRole('region', { name: 'Lunch' })).findByText('85.1 g')).toBeInTheDocument() // entries show what is stored
  const [entry] = (await api.get('/api/days/2026-11-10/diary')).body.meals.find((m: { key: string }) => m.key === 'lunch').entries
  expect(entry).toMatchObject({ amount: 85.05, portionName: null }) // 3 × 28.3495 g, sent to 2 decimals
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
  await waitFor(async () => expect((await api.get('/api/settings')).body).toEqual({ units: 'imperial' }))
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
