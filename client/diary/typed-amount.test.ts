import { gPerOz } from '../../shared/units.ts'
import { choiceOf, isAsStored, portionOf, typedAmount } from './typed-amount.ts'

const grams = { unit: 'g' as const }
const slice = { name: 'Scheibe', amount: 40 }
const inGrams = (amount: number) => ({ amount, portionName: null, portionCount: null })
const inSlices = (portionCount: number, amount = 40 * portionCount) => ({ amount, portionName: 'Scheibe', portionCount })

test('a stored choice stays exactly as it is while it is as shown, also typed back, and not with another unit or portion', () => {
  for (const [choice, portion, units, text] of [
    [inGrams(123.456), null, 'metric', '123.46'],
    [inGrams(100), null, 'imperial', '3.53'],
    [inSlices(0.333), slice, 'metric', '0.33'],
    [inGrams(150_000), null, 'metric', '150000'], // stored before there was a limit
  ] as const) {
    const typed = typedAmount(choice, portion, grams, units, true)
    expect(typed.text).toBe(text)
    expect(choiceOf(typed)).toBe(choice)
    const changed = { ...typed, text: '7' }
    expect(isAsStored(changed)).toBe(false)
    expect(choiceOf({ ...changed, text })).toBe(choice)
  }
  const ounces = typedAmount(inGrams(100), null, grams, 'imperial', true)
  expect(choiceOf({ ...ounces, unit: { label: 'g', per: 1 } })).toEqual(inGrams(3.53))
  expect(choiceOf({ ...ounces, portion: slice, text: '2' })).toEqual(inSlices(2))
})

test('one not stored is what its text says: portions as heavy as they are now', () => {
  const typed = typedAmount(inSlices(2, 70), slice, grams, 'metric', false)
  expect(typed.text).toBe('2')
  expect(isAsStored(typed)).toBe(false)
  expect(choiceOf(typed)).toEqual(inSlices(2, 80))
})

test('a text is a number of portions, grams, or ounces; what is no positive number is no amount', () => {
  expect(choiceOf({ ...typedAmount(inSlices(1), slice, grams, 'metric', true), text: '1,5' })).toEqual(inSlices(1.5, 60))
  expect(choiceOf({ ...typedAmount(inGrams(100), null, grams, 'metric', true), text: '250' })).toEqual(inGrams(250))
  expect(choiceOf({ ...typedAmount(inGrams(100), null, grams, 'imperial', true), text: '3' })).toEqual(inGrams(3 * gPerOz))
  for (const text of ['', '0', '-5', 'zwei']) expect(choiceOf({ ...typedAmount(inGrams(100), null, grams, 'metric', true), text }).amount).toBeNaN()
})

test('the portion a choice was logged in weighs what it did then', () => {
  expect(portionOf(inSlices(2, 70))).toEqual({ name: 'Scheibe', amount: 35 })
  expect(portionOf({ amount: 40, portionName: 'Scheibe', portionCount: null })).toEqual(slice)
  expect(portionOf(inGrams(80))).toBeNull()
})
