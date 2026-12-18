import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { SupplementsPage } from './SupplementsPage.tsx'
import { startTestApi } from './test-api.ts'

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
