import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { BandsCard } from './BandsCard.tsx'
import { startTestApi } from '../../testing/test-api.ts'
import { kgPerLb, setUnits } from '../../common/units.ts'

const red = { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 }
const blue = { name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 2 }

async function withBands(...bands: object[]) {
  const api = startTestApi()
  for (const band of bands) await api.post('/api/bands').send(band).expect(201)
  return api
}

/** Each band of a list as its text: swatch (hidden), name, range, how many. */
const rows = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent?.replace(/\s+/g, ' ').trim())

/** What a second request would be answered with is there by then. */
async function expectNoAlertAfterAWhile() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
}

/** Waits until the list of that name shows these bands (once the change is saved and the bands read again). */
const shows = (name: string, expected: string[]) => vi.waitFor(() => expect(rows(screen.getByRole('list', { name }))).toEqual(expected))

test('lists the bands by the middle of their range: name, range and how many, a swatch of its colour', async () => {
  await withBands(blue, red, { name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1 })
  render(<BandsCard />)
  const list = await screen.findByRole('list', { name: 'Bands' })
  expect(rows(list)).toEqual(['Red7–16 kg', 'Blue11–23 kg× 2', 'Black30 kg'])
  expect(within(list).getByRole('listitem', { name: 'Red' }).querySelector('[data-band-colour="red"]')).toHaveStyle({ backgroundColor: '#dc2626' })
})

test('without bands it says how to start', async () => {
  startTestApi()
  render(<BandsCard />)
  expect(await screen.findByText('No bands yet. Add each band you have, with the range printed on it.')).toBeInTheDocument()
})

test('adds a band: choosing its colour names it, and To left empty is the one value printed on it', async () => {
  const api = await withBands(red)
  render(<BandsCard />)
  await screen.findByRole('list', { name: 'Bands' })

  await userEvent.click(screen.getByRole('button', { name: 'Add band' }))
  const form = screen.getByRole('form', { name: 'New band' })
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Colour' }), 'Green')
  expect(within(form).getByRole('textbox', { name: 'Band name' })).toHaveValue('Green')
  await userEvent.type(within(form).getByRole('textbox', { name: 'From (kg)' }), '4,5')
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'How many' }), '2')
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))

  await shows('Bands', ['Green4.5 kg× 2', 'Red7–16 kg'])
  expect(screen.queryByRole('form', { name: 'New band' })).not.toBeInTheDocument()
  expect((await api.get('/api/bands')).body[0]).toEqual({ id: 2, name: 'Green', colour: 'green', minKg: 4.5, maxKg: 4.5, owned: 2, archived: false })
})

test('a band typed in lb is kept as the exact kg and shown in lb', async () => {
  const api = await withBands({ ...red, minKg: 15 * kgPerLb, maxKg: 35 * kgPerLb })
  await api.put('/api/settings').send({ units: 'imperial' }).expect(200)
  setUnits('imperial')
  render(<BandsCard />)
  expect(rows(await screen.findByRole('list', { name: 'Bands' }))).toEqual(['Red15–35 lb'])

  await userEvent.click(screen.getByRole('button', { name: 'Add band' }))
  const form = screen.getByRole('form', { name: 'New band' })
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Colour' }), 'Blue')
  await userEvent.type(within(form).getByRole('textbox', { name: 'From (lb)' }), '25')
  await userEvent.type(within(form).getByRole('textbox', { name: 'To (lb)' }), '50')
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))

  await shows('Bands', ['Red15–35 lb', 'Blue25–50 lb'])
  expect((await api.get('/api/bands')).body[1]).toMatchObject({ name: 'Blue', minKg: 25 * kgPerLb, maxKg: 50 * kgPerLb })
})

test('Save stays off while the band is none: no colour, a range upside down or no number', async () => {
  await withBands(red)
  render(<BandsCard />)
  await screen.findByRole('list', { name: 'Bands' })
  await userEvent.click(screen.getByRole('button', { name: 'Add band' }))
  const form = screen.getByRole('form', { name: 'New band' })
  const save = within(form).getByRole('button', { name: 'Save' })
  const from = within(form).getByRole('textbox', { name: 'From (kg)' })
  const to = within(form).getByRole('textbox', { name: 'To (kg)' })

  await userEvent.type(from, '16')
  await userEvent.type(to, '7')
  expect(save).toBeDisabled() // no colour, no name
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Colour' }), 'Orange')
  expect(save).toBeDisabled() // 16–7
  expect(to).toHaveAttribute('aria-invalid', 'true')
  await userEvent.clear(to)
  await userEvent.type(to, 'x')
  expect(save).toBeDisabled()
  await userEvent.clear(to)
  await userEvent.type(to, '20')
  expect(save).toBeEnabled()
  expect(to).toHaveAttribute('aria-invalid', 'false')
})

test('edits a band in place', async () => {
  const api = await withBands(red, blue)
  render(<BandsCard />)
  const list = await screen.findByRole('list', { name: 'Bands' })

  await userEvent.click(within(list).getByRole('button', { name: 'Edit Red' }))
  const form = screen.getByRole('form', { name: 'Edit band' })
  expect(within(form).getByRole('textbox', { name: 'From (kg)' })).toHaveValue('7')
  const to = within(form).getByRole('textbox', { name: 'To (kg)' })
  await userEvent.clear(to)
  await userEvent.type(to, '17')
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))

  await shows('Bands', ['Red7–17 kg', 'Blue11–23 kg× 2'])
  expect((await api.get('/api/bands')).body[0]).toEqual({ id: 1, ...red, maxKg: 17, archived: false })
})

test('a form takes the focus and gives it back to what opened it; a band archived passes it to the next', async () => {
  await withBands(red, blue)
  render(<BandsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add band' }))
  expect(screen.getByRole('form', { name: 'New band' })).toHaveFocus()
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Add band' })).toHaveFocus()

  await userEvent.click(screen.getByRole('button', { name: 'Edit Red' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Edit Red' })).toHaveFocus())

  await userEvent.click(screen.getByRole('button', { name: 'Archive Red' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Archive Blue' })).toHaveFocus())
})

test('archives a band and restores it', async () => {
  const api = await withBands(red, blue)
  render(<BandsCard />)
  const list = await screen.findByRole('list', { name: 'Bands' })

  await userEvent.click(within(list).getByRole('button', { name: 'Archive Red' }))
  await shows('Archived bands', ['Red7–16 kg Restore'])
  expect(rows(screen.getByRole('list', { name: 'Bands' }))).toEqual(['Blue11–23 kg× 2'])
  expect((await api.get('/api/bands')).body[0]).toMatchObject({ name: 'Red', archived: true })

  await userEvent.click(within(screen.getByRole('list', { name: 'Archived bands' })).getByRole('button', { name: 'Restore Red' }))
  await shows('Bands', ['Red7–16 kg', 'Blue11–23 kg× 2'])
  expect(screen.queryByRole('list', { name: 'Archived bands' })).not.toBeInTheDocument()
  expect((await api.get('/api/bands')).body[0]).toMatchObject({ name: 'Red', archived: false })
})

test('Save tapped twice adds one band, and says nothing is wrong', async () => {
  const api = await withBands()
  render(<BandsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add band' }))
  const form = screen.getByRole('form', { name: 'New band' })
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Colour' }), 'Green')
  await userEvent.type(within(form).getByRole('textbox', { name: 'From (kg)' }), '4.5')
  await userEvent.dblClick(within(form).getByRole('button', { name: 'Save' }))
  await shows('Bands', ['Green4.5 kg'])
  await expectNoAlertAfterAWhile()
  expect((await api.get('/api/bands')).body).toHaveLength(1)
})

test('a form left while its band is saved, and another opened: that one can be saved, and stays open with what is typed', async () => {
  await withBands(red, blue)
  render(<BandsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Red' }))
  const toApi = globalThis.fetch
  let answer = () => {}
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') await new Promise<void>((resolve) => (answer = resolve))
    return toApi(url, init)
  })
  const name = () => screen.getByRole('textbox', { name: 'Band name' })
  await userEvent.type(name(), ' 1')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Edit Blue' }))
  await userEvent.type(name(), ' long')
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  answer()
  await screen.findByRole('listitem', { name: 'Red 1' })
  expect(name()).toHaveValue('Blue long')
  expect(name()).toHaveFocus()
})

test('a refused band says why and keeps the form', async () => {
  await withBands(red)
  render(<BandsCard />)
  await screen.findByRole('list', { name: 'Bands' })
  await userEvent.click(screen.getByRole('button', { name: 'Add band' }))
  const form = screen.getByRole('form', { name: 'New band' })
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Colour' }), 'Red')
  await userEvent.type(within(form).getByRole('textbox', { name: 'From (kg)' }), '5')
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('This name is already taken.')).toBeInTheDocument()
  expect(screen.getByRole('form', { name: 'New band' })).toBeInTheDocument()
})

test('a change that could not be saved says why, with the icon of an error', async () => {
  await withBands(red)
  render(<BandsCard />)
  const archive = await screen.findByRole('button', { name: 'Archive Red' })
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(archive)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent("You're offline. This needs a connection.")
  expect(alert.querySelector('svg')).toBeInTheDocument()
})
