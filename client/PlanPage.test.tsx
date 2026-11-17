import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { PlanPage } from './PlanPage.tsx'
import { startTestApi } from './test-api.ts'

async function seed() {
  const api = startTestApi()
  await api.post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [] })
  await api
    .post('/api/plan')
    .send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: 'Alternate', optional: false })
  await api.post('/api/plan').send({ weekday: 3, exerciseId: 2, sets: '3–4', reps: '8–12', notes: '', optional: true })
  return api
}

test('shows the plan per weekday', async () => {
  await seed()
  render(<PlanPage />)

  const monday = await screen.findByRole('region', { name: 'Monday' })
  const pushUps = await within(monday).findByRole('group', { name: 'Push-ups' })
  expect(within(pushUps).getByRole('textbox', { name: 'Sets' })).toHaveValue('4')
  expect(within(pushUps).getByRole('textbox', { name: 'Reps' })).toHaveValue('4–8')
  expect(within(pushUps).getByRole('textbox', { name: 'Notes' })).toHaveValue('Alternate')
  expect(within(pushUps).getByRole('switch', { name: 'Optional' })).not.toBeChecked()

  const wednesday = screen.getByRole('region', { name: 'Wednesday' })
  expect(within(wednesday).getByRole('group', { name: 'Dips' })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Tuesday' })).queryByRole('group')).not.toBeInTheDocument()
})

test('saves changed fields of an entry', async () => {
  const api = await seed()
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })

  const sets = within(pushUps).getByRole('textbox', { name: 'Sets' })
  await userEvent.clear(sets)
  await userEvent.type(sets, '5')
  await userEvent.tab()
  await userEvent.click(within(pushUps).getByRole('switch', { name: 'Optional' }))

  expect(within(pushUps).getByRole('switch', { name: 'Optional' })).toBeChecked()
  await vi.waitFor(async () => {
    const saved = await api.get('/api/plan')
    expect(saved.body[0]).toMatchObject({ sets: '5', reps: '4–8', optional: true })
  })
})

test('adds an exercise to a weekday', async () => {
  const api = await seed()
  render(<PlanPage />)
  const tuesday = await screen.findByRole('region', { name: 'Tuesday' })
  await within(tuesday).findByRole('option', { name: 'Dips' })

  await userEvent.selectOptions(within(tuesday).getByRole('combobox', { name: 'Exercise to add' }), 'Dips')
  await userEvent.click(within(tuesday).getByRole('button', { name: 'Add' }))

  expect(await within(tuesday).findByRole('group', { name: 'Dips' })).toBeInTheDocument()
  const saved = await api.get('/api/plan')
  expect(saved.body).toContainEqual({ id: 3, weekday: 2, exerciseId: 2, sets: '', reps: '', notes: '', optional: false })
})

test('removes an entry from the plan', async () => {
  const api = await seed()
  render(<PlanPage />)
  const pushUps = await screen.findByRole('group', { name: 'Push-ups' })

  await userEvent.click(within(pushUps).getByRole('button', { name: 'Remove' }))

  await vi.waitFor(() => expect(screen.queryByRole('group', { name: 'Push-ups' })).not.toBeInTheDocument())
  const saved = await api.get('/api/plan')
  expect(saved.body.map((entry: { id: number }) => entry.id)).toEqual([2])
})

test('does not offer archived exercises for the plan', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Old exercise', groupIds: [] })
  await api.put('/api/exercises/3').send({ name: 'Old exercise', groupIds: [], measure: 'reps', archived: true })
  render(<PlanPage />)
  const monday = await screen.findByRole('region', { name: 'Monday' })
  await within(monday).findByRole('option', { name: 'Dips' })

  expect(within(monday).queryByRole('option', { name: 'Old exercise' })).not.toBeInTheDocument()
})
