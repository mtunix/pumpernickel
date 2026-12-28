import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { HistoryPage } from '../history/HistoryPage.tsx'
import { RemindersCard } from '../reminders/RemindersCard.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { useWaist, WaistEntry } from './WaistEntry.tsx'

/** As Today has it, which loads the waist. */
const Waist = (props: { date: string; save: (request: Promise<unknown>) => Promise<boolean> }) => <WaistEntry {...props} waist={useWaist(props.date)} />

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
    { date: '2026-11-02', cm: 90, neckCm: null, bodyFatPct: null },
    { date: '2026-11-10', cm: 88.5, neckCm: null, bodyFatPct: null },
  ])

  await userEvent.click(waist.getByRole('button', { name: 'Change waist' }))
  await userEvent.click(waist.getByRole('button', { name: 'Delete measurement' }))
  expect(await waist.findByText('90 cm')).toBeInTheDocument()
  unmount()

  render(<HistoryPage today="2026-11-10" />)
  expect(await screen.findByRole('img', { name: 'Waist (cm)' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Body fat, Navy method (%)' })).not.toBeInTheDocument() // no neck yet
})

test('neck: measured with the waist, kept for later waists, body fat by the Navy method on Today and in History', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await api.put('/api/waist/2026-11-02').send({ cm: 91 })
  const { unmount } = render(<TodayOverview today="2026-11-10" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  const waist = within(await screen.findByRole('group', { name: 'Waist' }))
  expect(await waist.findByText('Add your neck to estimate body fat (Navy method).')).toBeInTheDocument()

  await userEvent.click(waist.getByRole('button', { name: 'Measure waist' }))
  await userEvent.type(waist.getByRole('textbox', { name: 'Waist (cm)' }), '90')
  await userEvent.type(waist.getByRole('textbox', { name: 'Neck (cm)' }), '39')
  await userEvent.click(waist.getByRole('button', { name: 'Save' }))
  expect(await waist.findByText('39 cm', { exact: false })).toHaveTextContent('Neck 39 cm · Body fat ≈ 19 % (Navy method)')
  expect((await api.get('/api/waist/2026-11-10')).body).toMatchObject({ cm: 90, neckCm: 39, bodyFatPct: 19.1 })
  unmount()

  // A week later the neck is left empty: the last one is shown as the placeholder and used.
  const later = render(<TodayOverview today="2026-11-17" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  const nextWeek = within(await screen.findByRole('group', { name: 'Waist' }))
  await userEvent.click(await nextWeek.findByRole('button', { name: 'Measure waist' }))
  expect(nextWeek.getByRole('textbox', { name: 'Neck (cm)' })).toHaveAttribute('placeholder', 'Neck 39')
  expect(nextWeek.getByText(/leave it empty to keep 39 cm from/)).toBeInTheDocument()
  await userEvent.type(nextWeek.getByRole('textbox', { name: 'Waist (cm)' }), '89')
  await userEvent.click(nextWeek.getByRole('button', { name: 'Save' }))
  expect(await nextWeek.findByText('89 cm')).toBeInTheDocument()
  expect((await api.get('/api/waist/2026-11-17')).body).toMatchObject({ cm: 89, neckCm: null, lastNeck: { date: '2026-11-10', cm: 39 } })
  later.unmount()

  render(<HistoryPage today="2026-11-17" />)
  const bodyFat = await screen.findByRole('img', { name: 'Body fat, Navy method (%)' })
  expect(bodyFat.closest('figure')).toHaveTextContent('± 3.5 %: typical error of the method')
})

test('waist: a slower answer for a date already left does not replace the date shown', async () => {
  const api = startTestApi()
  await api.put('/api/waist/2026-11-02').send({ cm: 90 })
  const save = async () => true
  const { rerender } = render(<Waist date="2026-11-10" save={save} />)
  const waist = within(screen.getByRole('group', { name: 'Waist' }))
  expect(await waist.findByText('90 cm')).toBeInTheDocument()
  const fetchToApi = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('2026-11-09')) await new Promise((resolve) => setTimeout(resolve, 300)) // the date passed on the way
    return fetchToApi(url, init)
  })

  rerender(<Waist date="2026-11-09" save={save} />)
  rerender(<Waist date="2026-11-08" save={save} />)
  expect(await waist.findByText('90 cm')).toBeInTheDocument()
  await new Promise((resolve) => setTimeout(resolve, 500)) // the answer for the 9th has arrived
  expect(waist.getByText('90 cm')).toBeInTheDocument()
  expect(waist.queryByText('Waist: not measured yet')).not.toBeInTheDocument()
})

test('History shows no waist card before the first measurement', async () => {
  startTestApi()
  render(<HistoryPage today="2026-11-10" />)
  expect(await screen.findByText('No weigh-ins yet. Weigh in on Today.')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Waist' })).not.toBeInTheDocument()
})

test('reminders: off by default; switched on with another topic and time; the test message says why it failed', async () => {
  vi.stubEnv('NTFY_SERVERS', 'http://ntfy.local') // (a server the admin lists: reminders.ts)
  onTestFinished(() => void vi.unstubAllEnvs())
  const api = startTestApi()
  render(<RemindersCard />)
  const form = within(await screen.findByRole('form', { name: 'Reminders' }))
  expect(form.getByRole('switch', { name: 'Reminders on' })).not.toBeChecked()
  // Off: only the switch, nothing to save.
  expect(form.queryByRole('textbox', { name: 'Topic' })).not.toBeInTheDocument()
  expect(form.queryByRole('button', { name: 'Save reminders' })).not.toBeInTheDocument()

  await userEvent.click(form.getByRole('switch', { name: 'Reminders on' }))
  expect(form.getByRole('textbox', { name: 'Topic' })).toHaveValue('training')
  expect(form.getByLabelText('No weigh-in by')).toHaveValue('10:00')
  expect(form.getByLabelText('Nothing logged by')).toHaveValue('20:00')

  // The test message goes by what is saved: it waits for Save.
  expect(form.getByRole('button', { name: /Send test message/ })).toBeDisabled()
  await userEvent.click(form.getByRole('button', { name: 'Save reminders' }))
  expect(await form.findByText('Saved.')).toBeInTheDocument()
  expect(form.getByRole('button', { name: 'Save reminders' })).toBeDisabled()
  await userEvent.click(form.getByRole('button', { name: /Send test message/ }))
  expect(await form.findByText('Enter the ntfy server first.')).toBeInTheDocument()

  await userEvent.type(form.getByRole('textbox', { name: 'ntfy server' }), 'http://ntfy.local')
  await userEvent.clear(form.getByRole('textbox', { name: 'Topic' }))
  await userEvent.type(form.getByRole('textbox', { name: 'Topic' }), 'my-topic')
  await userEvent.clear(form.getByLabelText('Nothing logged by'))
  await userEvent.click(form.getByRole('button', { name: 'Save reminders' }))
  expect(await form.findByText('Saved.')).toBeInTheDocument()
  expect((await api.get('/api/reminders')).body).toMatchObject({
    enabled: true,
    serverUrl: 'http://ntfy.local',
    topic: 'my-topic',
    weighInBy: '10:00',
    loggedBy: null,
  })

  await userEvent.click(form.getByRole('button', { name: /Send test message/ }))
  expect(await form.findByText(/Could not reach ntfy at http:\/\/ntfy.local/)).toBeInTheDocument() // no network in tests

  // Switched off: the fields go, Save stays until it is saved.
  await userEvent.click(form.getByRole('switch', { name: 'Reminders on' }))
  expect(form.queryByRole('textbox', { name: 'Topic' })).not.toBeInTheDocument()
  await userEvent.click(form.getByRole('button', { name: 'Save reminders' }))
  expect(await form.findByText('Saved.')).toBeInTheDocument()
  expect((await api.get('/api/reminders')).body).toMatchObject({ enabled: false, topic: 'my-topic' })
})
