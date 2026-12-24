import { isGym } from './climbs.ts'

const yellow = { name: 'Yellow', swatch: 'yellow' }
const blue = { name: 'Blue', swatch: 'blue' }
const gym = { name: 'Boulder hall', colours: [yellow, blue] }

describe('isGym', () => {
  test('a name and 1 to 20 colours, each with a name and a swatch; two may look the same', () => {
    expect(isGym(gym)).toBe(true)
    expect(isGym({ ...gym, archived: true, colours: [{ id: 3, ...yellow, archived: true }, blue] })).toBe(true)
    expect(isGym({ ...gym, colours: [blue, { name: 'Dark blue', swatch: 'blue' }] })).toBe(true)
    // An archived colour's name is free again; of those in use each has its own.
    expect(isGym({ ...gym, colours: [{ id: 3, ...blue, archived: true }, { id: 4, ...blue, archived: true }, blue] })).toBe(true)
    expect(isGym({ ...gym, colours: Array.from({ length: 20 }, (_, i) => ({ name: `Colour ${i}`, swatch: 'white' })) })).toBe(true)
  })

  test.each([
    ['nothing', null],
    ['no name', { ...gym, name: ' ' }],
    ['a name of 41 characters', { ...gym, name: 'x'.repeat(41) }],
    ['archived as text', { ...gym, archived: 'no' }],
    ['no list of colours', { name: 'Boulder hall' }],
    ['no colour', { ...gym, colours: [] }],
    ['21 colours', { ...gym, colours: Array.from({ length: 21 }, (_, i) => ({ name: `Colour ${i}`, swatch: 'white' })) }],
    ['a colour that is none', { ...gym, colours: [yellow, null] }],
    ['a colour without a name', { ...gym, colours: [{ name: '', swatch: 'red' }] }],
    ['a swatch that is none', { ...gym, colours: [{ name: 'Beige', swatch: 'beige' }] }],
    ['a colour archived as a number', { ...gym, colours: [{ ...yellow, archived: 1 }] }],
    ['a colour id as text', { ...gym, colours: [{ ...yellow, id: '1' }] }],
    ['two colours of one name', { ...gym, colours: [yellow, { name: ' Yellow ', swatch: 'orange' }] }],
    [
      'one colour twice',
      {
        ...gym,
        colours: [
          { id: 1, ...yellow },
          { id: 1, ...blue },
        ],
      },
    ],
  ])('%s is no gym', (_, value) => {
    expect(isGym(value)).toBe(false)
  })
})
