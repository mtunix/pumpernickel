import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { GymsCard } from './GymsCard.tsx'
import { startTestApi } from '../../testing/test-api.ts'

const hall = {
  name: 'Hall',
  colours: [
    { name: 'Yellow', swatch: 'yellow' },
    { name: 'Green', swatch: 'green' },
    { name: 'Blue', swatch: 'blue' },
  ],
}

async function withGyms(...gyms: object[]) {
  const api = startTestApi()
  for (const gym of gyms) await api.post('/api/gyms').send(gym).expect(201)
  return api
}

/** The colours of a form, in their order: their names ("Pink (archived)"). */
const colourRows = (form: HTMLElement) =>
  within(within(form).getByRole('list', { name: 'Colours, easiest first' }))
    .getAllByRole('listitem')
    .map((row) => {
      const name = within(row).getByRole<HTMLInputElement>('textbox', { name: 'Name of the colour' }).value
      return within(row).queryByRole('button', { name: /^Restore/ }) ? `${name} (archived)` : name
    })

/** The colours a gym's line names, in their order. */
const coloursOf = (gym: HTMLElement) =>
  within(within(gym).getByRole('list', { name: 'Colours, easiest first' }))
    .getAllByRole('listitem')
    .map((colour) => colour.textContent)
const lineOf = (name: string) => screen.findByRole('listitem', { name })

test('lists the gyms with their colours, easiest first', async () => {
  await withGyms(hall)
  render(<GymsCard />)
  const gym = within(await screen.findByRole('list', { name: 'Gyms' })).getByRole('listitem', { name: 'Hall' })
  expect(coloursOf(gym)).toEqual(['Yellow', 'Green', 'Blue'])
  expect([...gym.querySelectorAll('[data-swatch]')].map((swatch) => swatch.getAttribute('data-swatch'))).toEqual(['yellow', 'green', 'blue'])
})

test('adds a gym: choosing how a colour looks names it, a row left empty is none', async () => {
  const api = await withGyms()
  render(<GymsCard />)
  expect(await screen.findByText('No gym yet. Add yours with the colours of its boulders, easiest first.')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Add gym' }))
  const form = screen.getByRole('form', { name: 'New gym' })
  const save = within(form).getByRole('button', { name: 'Save' })
  await userEvent.type(within(form).getByRole('textbox', { name: 'Name of the gym' }), 'Hall')
  expect(save).toBeDisabled() // no colour yet
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Looks' }), 'White')
  await userEvent.click(within(form).getByRole('button', { name: 'Add colour' }))
  await userEvent.selectOptions(within(form).getAllByRole('combobox', { name: 'Looks' })[1], 'Blue')
  const name = within(form).getAllByRole('textbox', { name: 'Name of the colour' })[1]
  expect(name).toHaveValue('Blue')
  await userEvent.clear(name)
  await userEvent.type(name, 'White')
  expect(save).toBeDisabled()
  expect(within(form).getByRole('status')).toHaveTextContent('Two colours in use are called “White”: rename or archive one.')
  await userEvent.clear(name)
  await userEvent.type(name, 'Dark blue')
  await userEvent.click(within(form).getByRole('button', { name: 'Add colour' }))
  await userEvent.click(save)

  expect(await screen.findByRole('listitem', { name: 'Hall' })).toBeInTheDocument()
  expect((await api.get('/api/gyms')).body).toEqual([
    {
      id: 1,
      name: 'Hall',
      archived: false,
      colours: [
        { id: 1, name: 'White', swatch: 'white', archived: false },
        { id: 2, name: 'Dark blue', swatch: 'blue', archived: false },
      ],
    },
  ])
})

test('opened to add one, the form is there with the focus in its name; saved, the focus goes on to Add gym', async () => {
  await withGyms()
  const page = render(<GymsCard add />)
  const form = within(await screen.findByRole('form', { name: 'New gym' }))
  await vi.waitFor(() => expect(form.getByRole('textbox', { name: 'Name of the gym' })).toHaveFocus()) // (an effect, after the form is there)
  await userEvent.keyboard('Hall')
  await userEvent.selectOptions(form.getByRole('combobox', { name: 'Looks' }), 'White')
  await userEvent.click(form.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('button', { name: 'Add gym' })).toHaveFocus()
  await lineOf('Hall')
  page.unmount()
  render(<GymsCard add />) // with one there already it just shows it
  await lineOf('Hall')
  expect(screen.queryByRole('form')).not.toBeInTheDocument()
})

test('a changed gym’s form closed, saved or not, the focus is back on its button', async () => {
  await withGyms(hall, { ...hall, name: 'Cellar' })
  render(<GymsCard />)
  for (const way of ['Save', 'Cancel']) {
    await userEvent.click(within(await lineOf('Cellar')).getByRole('button', { name: 'Edit Cellar' }))
    const form = screen.getByRole('form', { name: 'Edit gym' })
    expect(form).toHaveFocus()
    await userEvent.click(within(form).getByRole('button', { name: way }))
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Edit Cellar' })).toHaveFocus())
  }
})

test('edits a gym in place: a colour moved to easier, one archived and restored, a new one taken out again', async () => {
  const api = await withGyms(hall)
  render(<GymsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Hall' }))
  let form = screen.getByRole('form', { name: 'Edit gym' })
  expect(within(form).queryByRole('button', { name: 'Move Yellow to easier' })).toBeDisabled()
  await userEvent.click(within(form).getByRole('button', { name: 'Move Blue to easier' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Archive Yellow' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Add colour' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Remove colour 4' }))
  expect(colourRows(form)).toEqual(['Yellow (archived)', 'Blue', 'Green'])
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))

  // An archived colour leaves the gym's line; its place in the order stays.
  await vi.waitFor(async () => expect(coloursOf(await lineOf('Hall'))).toEqual(['Blue', 'Green']))
  const colours = async () => (await api.get('/api/gyms')).body[0].colours.map((colour: { id: number; archived: boolean }) => [colour.id, colour.archived])
  expect(await colours()).toEqual([
    [1, true],
    [3, false],
    [2, false],
  ])

  await userEvent.click(screen.getByRole('button', { name: 'Edit Hall' }))
  form = screen.getByRole('form', { name: 'Edit gym' })
  await userEvent.click(within(form).getByRole('button', { name: 'Restore Yellow' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))
  await vi.waitFor(async () => expect(coloursOf(await lineOf('Hall'))).toEqual(['Yellow', 'Blue', 'Green']))
})

test('archives a gym and restores it', async () => {
  const api = await withGyms(hall, { ...hall, name: 'Cellar' })
  render(<GymsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Archive Hall' }))
  const archived = await screen.findByRole('list', { name: 'Archived gyms' })
  expect(within(screen.getByRole('list', { name: 'Gyms' })).queryByText('Hall')).not.toBeInTheDocument()
  expect((await api.get('/api/gyms')).body[0]).toMatchObject({ name: 'Hall', archived: true })
  await userEvent.click(within(archived).getByRole('button', { name: 'Restore Hall' }))
  await vi.waitFor(() => expect(screen.queryByRole('list', { name: 'Archived gyms' })).not.toBeInTheDocument())
  expect((await api.get('/api/gyms')).body[0]).toMatchObject({ name: 'Hall', archived: false })
})

test('a refused gym says why and keeps the form', async () => {
  await withGyms(hall)
  render(<GymsCard />)
  await screen.findByRole('list', { name: 'Gyms' })
  await userEvent.click(screen.getByRole('button', { name: 'Add gym' }))
  const form = screen.getByRole('form', { name: 'New gym' })
  await userEvent.type(within(form).getByRole('textbox', { name: 'Name of the gym' }), 'Hall')
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Looks' }), 'Pink')
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('This name is already taken.')).toBeInTheDocument()
  expect(screen.getByRole('form', { name: 'New gym' })).toBeInTheDocument()
})

test("an archived colour's name can be used again; bringing it back then says why it can't", async () => {
  const api = await withGyms(hall)
  render(<GymsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Hall' }))
  const form = screen.getByRole('form', { name: 'Edit gym' })
  const save = within(form).getByRole('button', { name: 'Save' })
  await userEvent.click(within(form).getByRole('button', { name: 'Archive Blue' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Add colour' }))
  await userEvent.selectOptions(within(form).getAllByRole('combobox', { name: 'Looks' })[3], 'Blue')
  expect(save).toBeEnabled()
  await userEvent.click(within(form).getByRole('button', { name: 'Restore Blue (archived)' }))
  expect(save).toBeDisabled()
  expect(within(form).getByRole('status')).toHaveTextContent('Two colours in use are called “Blue”: rename or archive one.')
  await userEvent.click(within(form).getAllByRole('button', { name: 'Archive Blue' })[0])
  await userEvent.click(save)
  await vi.waitFor(async () => expect(coloursOf(await lineOf('Hall'))).toEqual(['Yellow', 'Green', 'Blue']))
  expect((await api.get('/api/gyms')).body[0].colours).toHaveLength(4)
})

test('a gym changed elsewhere while its form is open: the colours new there come in, the edits stay, and Save works', async () => {
  const api = await withGyms(hall)
  render(<GymsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Hall' }))
  const [stored] = (await api.get('/api/gyms')).body
  const [yellow, green, blue] = stored.colours
  const pink = { name: 'Pink', swatch: 'pink', archived: false }
  await api
    .put('/api/gyms/1')
    .send({ ...stored, colours: [yellow, pink, { ...green, name: 'Lime' }, blue] })
    .expect(200)

  const form = screen.getByRole('form', { name: 'Edit gym' })
  const names = () => within(form).getAllByRole('textbox', { name: 'Name of the colour' })
  await userEvent.type(names()[2], ' dark')
  await userEvent.click(within(form).getByRole('button', { name: 'Move Blue dark to easier' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))
  expect(await screen.findByText("The gym's colours have changed since you opened them. Check them and save again.")).toBeInTheDocument()
  await vi.waitFor(() => expect(colourRows(form)).toEqual(['Yellow', 'Pink', 'Blue dark', 'Lime']))
  await userEvent.click(within(form).getByRole('button', { name: 'Save' }))
  await vi.waitFor(async () => expect(coloursOf(await lineOf('Hall'))).toEqual(['Yellow', 'Pink', 'Blue dark', 'Lime']))
  expect(screen.queryByText(/have changed since/)).not.toBeInTheDocument()
})

test('Save is off while the gym is being sent: a second tap sends nothing', async () => {
  const api = await withGyms()
  render(<GymsCard />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add gym' }))
  const form = screen.getByRole('form', { name: 'New gym' })
  await userEvent.type(within(form).getByRole('textbox', { name: 'Name of the gym' }), 'Hall')
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Looks' }), 'Pink')
  const online = globalThis.fetch
  let answer = () => {}
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') await new Promise<void>((resolve) => (answer = resolve))
    return online(url, init)
  }) as typeof fetch)
  const save = within(form).getByRole('button', { name: 'Save' })
  await userEvent.click(save)
  expect(save).toBeDisabled()
  answer()
  expect(await lineOf('Hall')).toBeInTheDocument()
  expect((await api.get('/api/gyms')).body).toHaveLength(1)
})
