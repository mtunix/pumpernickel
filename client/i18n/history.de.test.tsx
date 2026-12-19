// History and the sync status in German: headings, weekday heads, numbers with a decimal comma and grouping, date
// ranges, the diet phases, and the offline texts (status bar, names of queued changes, the client's own messages).
import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { api } from '../common/api.ts'
import { addDays } from '../common/dates.ts'
import { HistoryPage } from '../history/HistoryPage.tsx'
import { resetLocalData } from '../offline/local-data.ts'
import { flush, resetQueue } from '../offline/queue.ts'
import { setStatus } from '../offline/status.ts'
import { labelOf, writes } from '../offline/writes.ts'
import { SyncStatus } from '../app/SyncStatus.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { setLanguage } from './index.ts'

const person = { validFrom: '2026-09-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

/** As energy/NutritionHistory.test.tsx (cut until 3 Nov, then maintain; 2,600 kcal a day) plus a little training. */
async function seed() {
  const server = startTestApi()
  await server.put('/api/profile').send(person)
  await server.put('/api/profile').send({ ...person, validFrom: '2026-11-04', goal: 'maintain' })
  for (let date = '2026-10-05'; date <= '2026-11-16'; date = addDays(date, 1)) {
    const day = Math.round((Date.parse(date) - Date.parse('2026-09-01')) / 864e5)
    await server.put(`/api/weights/${date}`).send({ kg: Math.round((85 - 0.05 * day) * 1000) / 1000 })
  }
  for (let date = '2026-10-19'; date <= '2026-11-15'; date = addDays(date, 1)) {
    await server.post(`/api/days/${date}/diary`).send({ meal: 'lunch', quick: { name: 'Food', nutrients: { kcal: 2600, protein: 170 } } })
    await server.put(`/api/days/${date}/status`).send({ complete: true })
  }
  await server.post('/api/groups').send({ name: 'Chest' })
  await server.post('/api/exercises').send({ name: 'Push-ups', groupIds: [1] })
  await server.put('/api/days/2026-11-02/exercises/1').send({ setsDone: 3 })
  await server.put('/api/days/2026-11-16/exercises/1').send({ setsDone: 1 })
  return server
}

beforeEach(async () => {
  await resetQueue()
  resetLocalData()
  setStatus({ online: true, stale: false })
})

test('History in German: headings, weekday heads, German numbers and date ranges, diet phases', async () => {
  await seed()
  setLanguage('de-DE')
  render(<HistoryPage today="2026-11-16" />)

  const nutrition = await screen.findByRole('region', { name: 'Ernährung' })
  expect(within(nutrition).getByRole('heading', { name: 'Ernährung' })).toBeInTheDocument()
  expect(within(nutrition).getByRole('tab', { name: '12 Wochen' })).toBeInTheDocument()
  expect(await within(nutrition).findByRole('img', { name: 'Gegessene kcal pro Tag gegen das Ziel' })).toBeInTheDocument()

  // Weekly averages: the week as "9.–15. Nov.", kcal grouped with a dot
  const averages = await screen.findByRole('table', { name: 'Schnitt 9.–15. Nov.' })
  expect(screen.getByText('7 von 7 Tagen eingetragen · 7 vollständig · Eiweißziel an 7 erreicht')).toBeInTheDocument()
  expect(within(averages).getByRole('row', { name: /^kcal/ })).toHaveTextContent(/^kcal2\.6002\.\d{3}$/)
  expect(within(averages).getByRole('row', { name: /^Ballaststoffe/ })).toHaveTextContent('Ballaststoffe0 g≥ 30 g')
  await userEvent.click(screen.getByRole('button', { name: 'Vorherige Woche' }))
  expect(screen.getByRole('table', { name: 'Schnitt 2.–8. Nov.' })).toBeInTheDocument()

  expect(screen.getByRole('heading', { name: 'Adaptiver Gesamtumsatz' })).toBeInTheDocument()
  const phases = screen.getByRole('list', { name: 'Ernährungsphasen' })
  expect(
    within(phases)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Haltenseit 4. Nov. · 2 Wo.', 'Abnehmen −0,5 % / Woche1. Sept. – 3. Nov. · 9 Wo.'])
  expect(screen.getByRole('button', { name: 'Wochen-Check-in' })).toBeInTheDocument()

  // Weight: a decimal comma
  const weighIns = await screen.findByRole('table', { name: 'Wiegen' })
  expect(within(weighIns).getAllByRole('row')[1]).toHaveTextContent('Mo., 16. Nov.81,2 kg')
  expect(within(weighIns).getByRole('button', { name: 'Wiegen vom Mo., 16. Nov. löschen' })).toBeInTheDocument()

  // Training: the weekday heads and the cells
  expect(screen.getByRole('heading', { name: 'Training' })).toBeInTheDocument()
  const grid = await screen.findByRole('table', { name: 'Sätze pro Muskelgruppe und Woche' })
  expect(within(grid).getByRole('cell', { name: 'Chest, Woche ab 2. Nov.: 3 Sätze' })).toHaveTextContent('3')
  const days = screen.getByRole('table', { name: 'Trainingstage' })
  expect(
    within(days)
      .getAllByRole('rowheader')
      .map((head) => head.textContent),
  ).toEqual(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'])
  expect(within(days).getByRole('cell', { name: 'Mo., 16. Nov.: 1 Satz' })).toBeInTheDocument()
  expect(within(days).getByRole('cell', { name: 'Di., 10. Nov.: Ruhetag' })).toBeInTheDocument()
  expect(screen.getByText('2 Trainingstage in 8 Wochen')).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Übung' })).toHaveDisplayValue('Wähle eine Übung…')
})

test('the sync status and offline messages in German', async () => {
  startTestApi()
  const online = globalThis.fetch
  setLanguage('de-DE')
  render(<SyncStatus />)

  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  await act(() => api.send(writes.weighIn({ date: '2026-11-10' }, 80.5)))
  expect(await screen.findByText('1 Änderung wartet aufs Senden')).toBeInTheDocument()
  await act(() => api.send(writes.dayComplete({ date: '2026-11-10' }, true)))
  expect(await screen.findByText('2 Änderungen warten aufs Senden')).toBeInTheDocument()
  await expect(api.post('/api/groups', { name: 'Brust' })).rejects.toThrow('Du bist offline. Dafür braucht es eine Verbindung.')
  act(() => setStatus({ stale: true }))
  expect(screen.getByText('Offline – gespeicherte Daten')).toBeInTheDocument()

  // The names of queued changes, quoted names in German quotes
  expect(labelOf('PUT', '/api/weights/2026-11-10', undefined)).toBe('Wiegen · 2026-11-10')
  expect(labelOf('POST', '/api/days/2026-11-10/diary', { name: 'Skyr' })).toBe('Essen eintragen · „Skyr“ · 2026-11-10')

  vi.stubGlobal('fetch', online)
  await act(() => flush())
  act(() => setStatus({ online: true, stale: false }))
  expect(screen.queryByText(/warten aufs Senden|wartet aufs Senden/)).not.toBeInTheDocument()
})

test('a refused queued change in German, named in the language shown', async () => {
  startTestApi()
  const online = globalThis.fetch
  render(<SyncStatus />)

  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  await act(() => api.send({ method: 'POST', url: '/api/days/2026-11-10/activities', body: { code: '02010', minutes: 30 }, optimistic: { name: 'Radfahren' } }))
  vi.stubGlobal('fetch', online)
  await act(() => flush()) // no weight yet: the server refuses it
  expect(await screen.findByText(/^Not saved: Add activity · “Radfahren” · 2026-11-10$/)).toBeInTheDocument() // queued in English

  act(() => setLanguage('de-DE'))
  const alert = within(screen.getByRole('alert'))
  expect(alert.getByText('Nicht gespeichert: Aktivität hinzufügen · „Radfahren“ · 2026-11-10')).toBeInTheDocument()
  expect(alert.getByRole('button', { name: 'Nochmal versuchen' })).toBeInTheDocument()
  expect(alert.getByRole('button', { name: 'Änderung verwerfen' })).toBeInTheDocument()
})
