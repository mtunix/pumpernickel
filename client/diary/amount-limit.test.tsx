// The limit of an amount (shared/diary/rules.ts maxAmount) in the fields that take one: said there, nothing sent.
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { AmountStep } from './AmountStep.tsx'
import { ComboStep } from './ComboStep.tsx'
import { DiaryMeals } from './DiaryMeals.tsx'
import { FoodsPage } from './FoodsPage.tsx'
import type { Combo } from './diary-types.ts'
import { DiaryEntry } from '../../server/diary/entities.ts'
import { firstUserEm, newSqliteDatabase } from '../../server/testing/test-databases.ts'
import { startTestApi } from '../testing/test-api.ts'

const none = { protein: null, carbs: null, sugar: null, fat: null, saturatedFat: null, fibre: null, salt: null }
const oats = { name: 'Haferflocken', brand: null, unit: 'g' as const, nutrients: { kcal: 370, ...none }, portions: [{ name: 'Tasse', amount: 80 }] }
const limit = 'An amount is at most 100,000 g or ml.'

async function retype(field: HTMLElement, text: string) {
  await userEvent.clear(field)
  await userEvent.type(field, text)
}

test('the amount of a food: over the limit, also as portions, it is said and cannot be added', async () => {
  const onSubmit = vi.fn()
  render(
    <AmountStep food={oats} meals={[]} initial={{ meal: 'lunch', amount: 80, portionName: 'Tasse', portionCount: 1 }} submitLabel="Add" onSubmit={onSubmit} />,
  )
  await retype(screen.getByRole('textbox', { name: 'Number of portions' }), '1251') // × 80 g
  expect(screen.getByRole('alert')).toHaveTextContent(limit)
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  await retype(screen.getByRole('textbox', { name: 'Number of portions' }), '1250')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(onSubmit).toHaveBeenCalledWith({ meal: 'lunch', amount: 100_000, portionName: 'Tasse', portionCount: 1250 })
})

test('an item of a combo: over the limit it is said and the combo cannot be logged', async () => {
  const food = { ...oats, id: 'food:1', foodId: 1 }
  const items = [{ foodId: 1, food, amount: 50, portionName: null, portionCount: null, nutrients: oats.nutrients }]
  const combo = { id: 1, name: 'Morgens', items } as unknown as Combo
  render(<ComboStep combo={combo} meals={[]} meal="breakfast" onSubmit={() => undefined} />)
  const field = screen.getByRole('textbox', { name: 'Amount of Haferflocken' })
  await retype(field, '100001')
  expect(field).toBeInvalid()
  expect(screen.getByRole('listitem', { name: 'Haferflocken' })).toHaveTextContent(limit)
  expect(screen.getByRole('button', { name: /Add|Log/ })).toBeDisabled()
})

test.each([
  ['an amount', { amount: 100 }, { amount: 150_000 }, 'Amount (g)', '150000'],
  ['portions', { portionName: 'Tasse', portionCount: 1 }, { amount: 160_000, portionCount: 2000 }, 'Number of portions', '2000'],
])('an entry stored over the limit before there was one, as %s, is moved to another meal as it is', async (_as, logged, stored, field, shown) => {
  const orm = newSqliteDatabase()
  const api = startTestApi({}, {}, orm)
  await api.post('/api/your-foods').send(oats).expect(201)
  const { id } = (
    await api
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'breakfast', foodId: 1, ...logged })
      .expect(201)
  ).body
  await (await firstUserEm(orm)).nativeUpdate(DiaryEntry, { id }, stored)
  render(<DiaryMeals date="2026-11-10" onChange={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: /Haferflocken/ }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Change entry' }))

  // another amount over the limit is refused as anywhere; the one it has is not
  const input = sheet.getByRole('textbox', { name: field })
  await retype(input, '170000')
  expect(sheet.getByRole('alert')).toHaveTextContent(limit)
  expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  await retype(input, shown)
  expect(sheet.queryByRole('alert')).not.toBeInTheDocument()
  await userEvent.click(sheet.getByRole('radio', { name: 'Lunch' }))
  await userEvent.click(sheet.getByRole('button', { name: 'Save' }))

  expect(await within(await screen.findByRole('region', { name: 'Lunch' })).findByText('Haferflocken')).toBeInTheDocument()
  expect((await api.get('/api/days/2026-11-10/diary').expect(200)).body.meals[1].entries).toMatchObject([{ id, ...stored }])
})

test.each([
  ['Recipes', /New recipe/, 'Add ingredient', 'Create recipe', '/api/recipes'],
  ['Combos', /New combo/, 'Add food', 'Create combo', '/api/combos'],
])('%s: an item over the limit is said on saving, nothing is saved', async (tab, create, add, save, url) => {
  const api = startTestApi()
  await api.post('/api/your-foods').send(oats).expect(201)
  render(<FoodsPage />)
  await userEvent.click(screen.getByRole('tab', { name: tab }))
  await userEvent.click(await screen.findByRole('button', { name: create }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Zu viel')
  await userEvent.click(screen.getByRole('button', { name: add }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'hafer')
  await userEvent.click(await screen.findByRole('button', { name: /Haferflocken/ }))
  await userEvent.click(within(await screen.findByRole('form', { name: 'Amount' })).getByRole('button', { name: 'Add' }))
  await retype(screen.getByRole('textbox', { name: 'Amount of Haferflocken' }), '1251') // × 80 g
  await userEvent.click(screen.getByRole('button', { name: save }))
  expect(await screen.findByRole('alert')).toHaveTextContent(limit)
  expect((await api.get(url).expect(200)).body).toEqual([])
})
