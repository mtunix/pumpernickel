import { act, renderHook } from '@testing-library/react'
import { keptSetting } from './kept-setting.ts'
import { forgetPersonal, type Me, personalKey, setActivePerson } from './person.ts'

const person = (id: string) => ({ id, username: id }) as Me
const kept = (id: string) => localStorage.getItem(personalKey(id, 'size'))

/** A size, kept as "s3"; 1 until it is set. */
const size = (apply?: () => void) => keptSetting('size', (text) => Number(text?.slice(1)) || 1, { write: (value) => `s${value}`, apply })

beforeEach(() => setActivePerson(person('anna')))
afterEach(() => {
  setActivePerson(null)
  for (const id of ['anna', 'ben']) forgetPersonal(id)
})

test('a setting kept: the default until it is set, then the one set, also after the next start', () => {
  const setting = size()
  expect(setting.get()).toBe(1)
  expect(kept('anna')).toBeNull() // reading keeps nothing
  setting.set(3)
  expect(setting.get()).toBe(3)
  expect(kept('anna')).toBe('s3')
  expect(size().get()).toBe(3)
})

test('a change is applied and the components render with it; the one in use already does neither', () => {
  const seen: string[] = []
  const setting = size(() => seen.push(`applied ${setting.get()}`))
  const { result } = renderHook(() => {
    const value = setting.use()
    seen.push(`rendered ${value}`)
    return value
  })
  act(() => setting.set(3))
  act(() => setting.set(3))
  expect(result.current).toBe(3)
  expect(seen).toEqual(['rendered 1', 'applied 3', 'rendered 3'])
})

test("the next person's own is read on its own, and kept for them also when it is the one in use", () => {
  const setting = size()
  setting.set(3)
  setActivePerson(person('ben'))
  expect(setting.get()).toBe(3) // until it is set
  expect(setting.stored()).toBe(1)
  setting.set(3)
  expect(kept('ben')).toBe('s3')
})
