import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { HistoryPage } from './HistoryPage.tsx'
import { RemindersCard } from './RemindersCard.tsx'
import { startTestApi } from './test-api.ts'
import { TodayOverview } from './TodayOverview.tsx'

test('waist: measured below the weigh-in, the last one shown on later days, charted in History', async () => {
  const api = startTestApi()
  await api.put('/api/waist/2026-11-02').send({ cm: 90 })
  const { unmount } = render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  const waist = within(await screen.findByRole('group', { name: 'Waist' }))
  expect(await waist.findByText('90 cm')).toBeInTheDocument()
  expect(waist.getByText(/2 Nov/)).toBeInTheDocument()

  await userEvent.click(waist.getByRole('button', { name: 'Measure waist' }))
  await userEvent.type(waist.getByRole('textbox', { name: 'Waist (cm)' }), '88,5')
  await userEvent.click(waist.getByRole('button', { name: 'Save' }))
  expect(await waist.findByText('88.5 cm')).toBeInTheDocument()
  expect(waist.queryByText(/2 Nov/)).not.toBeInTheDocument()
  expect(waist.getByRole('button', { name: 'Change waist' })).toBeInTheDocument()
  expect((await api.get('/api/waist')).body).toEqual([
    { date: '2026-11-02', cm: 90 },
    { date: '2026-11-10', cm: 88.5 },
  ])

  await userEvent.click(waist.getByRole('button', { name: 'Change waist' }))
  await userEvent.click(waist.getByRole('button', { name: 'Delete waist' }))
  expect(await waist.findByText('90 cm')).toBeInTheDocument()
  unmount()

  render(<HistoryPage today="2026-11-10" />)
  expect(await screen.findByRole('img', { name: 'Waist (cm)' })).toBeInTheDocument()
})

test('History shows no waist card before the first measurement', async () => {
  startTestApi()
  render(<HistoryPage today="2026-11-10" />)
  expect(await screen.findByText('No weigh-ins yet. Weigh in on Today.')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Waist' })).not.toBeInTheDocument()
})

test('reminders: off by default; switched on with another topic and time; the test message says why it failed', async () => {
  const api = startTestApi()
  render(<RemindersCard />)
  const form = within(await screen.findByRole('form', { name: 'Reminders' }))
  expect(form.getByRole('switch', { name: 'Reminders on' })).not.toBeChecked()
  expect(form.getByRole('textbox', { name: 'Topic' })).toHaveValue('training')
  expect(form.getByLabelText('No weigh-in by')).toHaveValue('10:00')
  expect(form.getByLabelText('Nothing logged by')).toHaveValue('20:00')

  await userEvent.click(form.getByRole('button', { name: /Send test message/ }))
  expect(await form.findByText('Enter the ntfy server first.')).toBeInTheDocument()

  await userEvent.click(form.getByRole('switch', { name: 'Reminders on' }))
  await userEvent.type(form.getByRole('textbox', { name: 'ntfy server' }), 'http://ntfy.local')
  await userEvent.clear(form.getByRole('textbox', { name: 'Topic' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Topic' }), 'person')
  await userEvent.clear(form.getByLabelText('Nothing logged by'))
  await userEvent.click(form.getByRole('button', { name: 'Save reminders' }))
  expect(await form.findByText('Saved.')).toBeInTheDocument()
  expect((await api.get('/api/reminders')).body).toMatchObject({ enabled: true, serverUrl: 'http://ntfy.local', topic: 'person', weighInBy: '10:00', loggedBy: null })

  await userEvent.click(form.getByRole('button', { name: /Send test message/ }))
  expect(await form.findByText(/Could not reach ntfy at http:\/\/ntfy.local/)).toBeInTheDocument() // no network in tests
})
