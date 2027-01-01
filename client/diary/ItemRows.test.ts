import type { Item } from './diary-types.ts'
import { draftOf, itemBody } from './ItemRows.tsx'

const bread = { id: 'food:1', foodId: 1, name: 'Brot', unit: 'g', portions: [{ name: 'Scheibe', amount: 40 }] } as unknown as Item['food']

test('a number of portions left as shown, with 2 decimals, is sent as stored, so a portion keeps its weight', () => {
  const draft = draftOf({ food: bread, amount: 13.32, portionName: 'Scheibe', portionCount: 0.333 })
  expect(draft.text).toBe('0.33')
  expect(itemBody(draft)).toEqual({ foodId: 1, amount: 13.32, portionName: 'Scheibe', portionCount: 0.333 })
})
