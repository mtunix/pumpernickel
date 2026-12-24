import type { Exercise } from '../types.ts'
import { harderName, yoursOf } from './library.ts'

const own = (id: number, name: string, libraryId: string | null = null, archived = false) => ({ id, name, libraryId, archived }) as Exercise

test('the harder variation is named as you call it: linked, of its name or looking like it; else as the library does', () => {
  expect(harderName('negative-dip', [])).toBe('Dip')
  expect(harderName('negative-dip', [own(1, 'Parallel bars', 'dip'), own(2, 'Dips')])).toBe('Parallel bars')
  expect(harderName('negative-dip', [own(1, 'Dips')])).toBe('Dips')
  expect(harderName('negative-dip', [own(1, 'Dips on a machine')])).toBe('Dip')
  expect(harderName('negative-dip', [own(1, 'Dips', 'ring-dip')])).toBe('Dip') // (linked: it is that other one)
  expect(harderName('ring-dip', [own(1, 'Dips')])).toBeUndefined() // the top
  expect(harderName(null, [own(1, 'Dips')])).toBeUndefined()
})

test('of several that look like it, one not archived', () => {
  const dip = { id: 'dip', name: 'Dip' } as const
  expect(yoursOf([own(1, 'Dips', null, true), own(2, 'Parallel bar dips')], dip)?.id).toBe(2)
  expect(yoursOf([own(1, 'Dips', null, true)], dip)?.id).toBe(1)
})
