import { render, screen } from '@testing-library/react'
import { BandPicker } from './BandPicker.tsx'

const band = (id: number, name: string, colour: 'red' | 'blue') => ({ id, name, colour, minKg: 7, maxKg: 16, owned: 1, archived: false })

test('a band picked reads as pressed in light and dark mode alike, as the other toggles (RPE) do', () => {
  render(<BandPicker name="Bands of next set" ids={[1]} bands={[band(1, 'Red', 'red'), band(2, 'Blue', 'blue')]} onChange={() => {}} />)
  const picked = screen.getByRole('button', { name: 'Red', pressed: true }).className.split(/\s+/)
  // The app's pressed look: the primary colour filled in, with its own text colour …
  expect(picked).toEqual(expect.arrayContaining(['bg-primary', 'text-primary-foreground']))
  // … and no background or border of dark mode over it (the outline button's dark:bg-input/30 hid it there).
  expect(picked.filter((name) => /^dark:(bg|border)-/.test(name) && !/^dark:(bg|border)-primary/.test(name))).toEqual([])
  const other = screen.getByRole('button', { name: 'Blue', pressed: false }).className.split(/\s+/)
  expect(other).not.toContain('bg-primary')
})
