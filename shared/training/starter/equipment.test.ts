// Equipment as lists of ids: what is one, and as it is stored.
import { equipmentIn, equipmentText, fits, isEquipmentList } from './equipment.ts'

test('a list of known ids; stored once each in the list’s order, comma-separated, none as an empty text', () => {
  expect(isEquipmentList(['bands', 'pull-up-bar'])).toBe(true)
  expect(isEquipmentList(['pole'])).toBe(true)
  expect(isEquipmentList([])).toBe(true)
  for (const no of ['bands', null, undefined, ['trampoline'], [1]]) expect(isEquipmentList(no)).toBe(false)
  expect(equipmentText(['bands', 'pull-up-bar', 'bands'])).toBe('pull-up-bar,bands')
  expect(equipmentText([])).toBe('')
  expect(equipmentIn('pull-up-bar,bands')).toEqual(['pull-up-bar', 'bands'])
  expect(equipmentIn('')).toEqual([])
  expect(equipmentIn(null)).toBeNull()
})

test('what is needed fits what there is when all of it is there; null: everything is', () => {
  expect(fits(['pull-up-bar', 'bands'], ['bands', 'hangboard', 'pull-up-bar'])).toBe(true)
  expect(fits(['pull-up-bar', 'added-weight'], ['pull-up-bar'])).toBe(false)
  expect(fits([], [])).toBe(true)
  expect(fits(['machine'], null)).toBe(true)
})
