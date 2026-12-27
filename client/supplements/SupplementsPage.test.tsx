import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { SupplementsPage } from './SupplementsPage.tsx'
import { startTestApi } from '../testing/test-api.ts'

test('creatine from the preset holds water; a past period is filled in; one that was taken is archived', async () => {
  const api = startTestApi()
  render(<SupplementsPage />)

  await userEvent.click(await screen.findByRole('button', { name: 'Add supplement' }))
  await userEvent.click(screen.getByRole('button', { name: 'Creatine' }))
  expect(screen.getByRole('switch')).toBeChecked()
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect((await api.get('/api/supplements')).body[0]).toMatchObject({ name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })

  // Typing a name: only creatine holds water.
  await userEvent.click(await screen.findByRole('button', { name: 'Add supplement' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Magnesium')
  expect(screen.getByRole('switch')).not.toBeChecked()

  await userEvent.click(screen.getByRole('button', { name: /holds water/, expanded: false }))
  await userEvent.click(await screen.findByRole('button', { name: /Log a period/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Taken every day' }))
  expect(await screen.findByText(/taken on 27 of the last 28 days/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
  expect(await screen.findByText(/No supplements yet/)).toBeInTheDocument()
  expect((await api.get('/api/supplements?archived=1')).body).toHaveLength(1)
})

test('a supplement last taken in an earlier year says so', async () => {
  const api = startTestApi()
  await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg' })
  await api.put('/api/supplements/1/intake/2024-03-03').send({})
  render(<SupplementsPage />)
  expect(await screen.findByRole('button', { name: /^Zinc/ })).toHaveTextContent(/last 3 Mar 2024/)
})

test("a supplement's time of day is picked by name (the meals as renamed in the diary) and shown in the list", async () => {
  const api = startTestApi()
  await api.put('/api/meals').send([{ key: 'lunch', name: 'Mittag' }])
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule' })
  render(<SupplementsPage />)

  await userEvent.click(await screen.findByRole('button', { name: /Omega-3/, expanded: false }))
  const when = screen.getByRole('combobox', { name: 'When' })
  expect(when).toHaveDisplayValue('Any time')
  expect([...(when as HTMLSelectElement).options].map((o) => o.text)).toEqual(['On waking', 'Breakfast', 'Mittag', 'Dinner', 'Before bed', 'Any time'])
  await userEvent.selectOptions(when, 'Mittag')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/^1 capsule · Mittag · /)).toBeInTheDocument()
  expect((await api.get('/api/supplements')).body[0].slot).toBe('lunch')
})

test('how often: every day, as needed, training days, or chosen weekdays; days not due are no missed dots', async () => {
  const api = startTestApi()
  await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg' })
  render(<SupplementsPage />)

  await userEvent.click(await screen.findByRole('button', { name: /Zinc/, expanded: false }))
  const often = screen.getByRole('combobox', { name: 'How often' })
  expect([...(often as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Every day', 'As needed', 'Training days', 'On weekdays'])
  await userEvent.selectOptions(often, 'On weekdays')
  // A weekday must be picked before it can be saved.
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Saturday' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/^10 mg · Sat, Sun · taken on 0 of 8 due days in the last 28 days/)).toBeInTheDocument()
  expect((await api.get('/api/supplements')).body[0]).toMatchObject({ schedule: 'weekdays', weekdays: [6, 7] })
  // The dots: only Saturdays and Sundays can be missed.
  await vi.waitFor(() => {
    const missed = screen.getAllByTitle(/: not taken$/).map((dot) => dot.title)
    expect(missed.length).toBeGreaterThan(0)
    expect(missed.filter((title) => !/^(Sat|Sun) /.test(title))).toEqual([])
  })
  expect(screen.getAllByRole('img', { name: /^Mon .*: not due$/ }).length).toBeGreaterThan(0)

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'How often' }), 'As needed')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/^10 mg · as needed · taken on 0 days of the last 28/)).toBeInTheDocument()
})

test('reminders per time of day: the times in use, each with its Remind by; while reminders are off it says where to switch them on', async () => {
  const api = startTestApi()
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule', slot: 'lunch' })
  await api.post('/api/supplements').send({ name: 'Magnesium', dose: 300, unit: 'mg', slot: 'bed', schedule: 'optional' })
  render(<SupplementsPage />)

  const reminders = within(await screen.findByRole('region', { name: 'Reminders' }))
  expect(reminders.getAllByLabelText(/^Remind at /).map((input) => input.getAttribute('aria-label'))).toEqual(['Remind at Lunch', 'Remind at Before bed'])
  expect(await reminders.findByText(/Reminders are off: switch them on under Settings → Reminders/)).toBeInTheDocument()
  await userEvent.type(reminders.getByLabelText('Remind at Lunch'), '14:00')
  await userEvent.tab()
  await vi.waitFor(async () => expect((await api.get('/api/supplements/slots')).body[2]).toMatchObject({ key: 'lunch', remindBy: '14:00' }))
  expect(await screen.findByText(/^1 capsule · Lunch · reminder 14:00 · /)).toBeInTheDocument()
  // The supplement's own reminder time is gone from the form.
  await userEvent.click(screen.getByRole('button', { name: /Omega-3/, expanded: false }))
  expect(screen.queryByLabelText('Remind at')).not.toBeInTheDocument()
})

test('timing hints: a new supplement starts at its suggested time until When is changed; competing ones at one time are named in the form and above the list', async () => {
  const api = startTestApi()
  await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg', slot: 'dinner' })
  render(<SupplementsPage />)
  const apart = 'Zinc and Calcium compete for absorption: take them at different times.'

  await userEvent.click(await screen.findByRole('button', { name: 'Add supplement' }))
  await userEvent.click(screen.getByRole('button', { name: 'Calcium' }))
  expect(screen.getByRole('combobox', { name: 'When' })).toHaveDisplayValue('Dinner')
  expect(screen.getByText(apart)).toBeInTheDocument() // under When, for the time picked
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(within(await screen.findByRole('region', { name: 'Timing hints' })).getByText(apart)).toBeInTheDocument()
  expect((await api.get('/api/supplements')).body[1]).toMatchObject({ name: 'Calcium', dose: 500, unit: 'mg', slot: 'dinner' })

  await userEvent.click(await screen.findByRole('button', { name: 'Add supplement' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Vitamin D3')
  expect(screen.getByRole('combobox', { name: 'When' })).toHaveDisplayValue('Lunch')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'When' }), 'Before bed')
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' 2000')
  expect(screen.getByRole('combobox', { name: 'When' })).toHaveDisplayValue('Before bed') // picked by hand: kept
  expect(screen.getByText('Vitamin D3 2000 is taken up better with a meal that has some fat.')).toBeInTheDocument()
})
