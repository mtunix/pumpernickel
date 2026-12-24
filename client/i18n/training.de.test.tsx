// The Training screen in German (and the en-US date): the Up next card, sets with a decimal comma, the next-step
// hint, Later today, the week, a rest day and the hang timer.
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { HistoryPage } from '../history/HistoryPage.tsx'
import { TrainingPage } from '../training/TrainingPage.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { setLanguage } from './index.ts'

// 2026-12-16 is a Wednesday (weekday 3); last time was the Wednesday before.
async function seedWednesday() {
  const api = startTestApi()
  await api.post('/api/groups').send({ name: 'Rücken' })
  await api.post('/api/exercises').send({ name: 'Klimmzüge', groupIds: [1] })
  await api.post('/api/exercises').send({ name: 'Hängen', groupIds: [1] })
  await api.put('/api/exercises/1').send({ name: 'Klimmzüge', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
  await api.put('/api/exercises/2').send({ name: 'Hängen', groupIds: [1], measure: 'seconds', track: 'amount', archived: false })
  await api.post('/api/plan').send({ weekday: 3, exerciseId: 1, sets: '4', reps: '4–8', notes: '', optional: false })
  await api.post('/api/plan').send({ weekday: 3, exerciseId: 2, sets: '3', reps: '10 s, 3 min rest', notes: '', optional: false })
  await api.put('/api/days/2026-12-09/exercises/1').send({ setsDone: 2 })
  await api.put('/api/days/2026-12-09/exercises/1/sets/1').send({ reps: 8, weightKg: 47.5 })
  await api.put('/api/days/2026-12-09/exercises/1/sets/2').send({ reps: 8, weightKg: 47.5 })
  return api
}

test('the Training screen in German: Als Nächstes, sets with a decimal comma, the hint and the week', async () => {
  const api = await seedWednesday()
  setLanguage('de-DE')
  render(<TrainingPage today="2026-12-16" />)

  const card = within(await screen.findByRole('listitem', { name: 'Klimmzüge' }))
  expect(screen.getByRole('heading', { name: 'Mi., 16. Dez.' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Als Nächstes' })).toBeInTheDocument()
  expect(await card.findByText('8, 8 × 47,5 kg')).toBeInTheDocument()
  expect(card.getByText(/Letztes Mal, Mi\., 9\. Dez\./)).toBeInTheDocument()
  expect(card.getAllByText('zuletzt 8 × 47,5')).toHaveLength(2)
  expect(card.getByText('0 / 4 Sätze')).toBeInTheDocument()
  expect(card.getByLabelText('Nächster Schritt')).toHaveTextContent('Letztes Mal hat jeder Satz 4–8 Wdh. geschafft: steigere auf 50 kg.')

  // The next set as a field holds it, with a decimal comma; logged as it stands.
  expect(card.getByRole('textbox', { name: 'Wiederholungen, nächster Satz' })).toHaveValue('8')
  expect(card.getByRole('textbox', { name: 'kg, nächster Satz' })).toHaveValue('47,5')
  await userEvent.click(card.getByRole('button', { name: 'Satz 1 eintragen · 8 × 47,5 kg' }))
  expect(card.getByText('1 / 4 Sätze')).toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Details' }))
  expect(card.getByRole('textbox', { name: 'kg, Satz 1' })).toHaveValue('47,5')
  await vi.waitFor(async () => {
    const entry = (await api.get('/api/days/2026-12-16')).body.entries[0]
    expect(entry.details).toEqual([{ setNumber: 1, reps: 8, weightKg: 47.5, easierReps: null, timedReps: null, bands: null }])
  })

  expect(screen.getByRole('heading', { name: 'Später heute' })).toBeInTheDocument()
  expect(screen.getByRole('progressbar', { name: '0 von 2 erledigt' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Extra hinzufügen' })).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Diese Woche' })).toBeInTheDocument()
  expect(screen.getByText(/14\. Dez\. – 20\. Dez\. · Ziel: 8–12 Sätze pro Muskelgruppe/)).toBeInTheDocument()
})

test('half sets, of a muscle that only helps, with a decimal comma: in the week and the history', async () => {
  const api = startTestApi()
  await api.put('/api/settings').send({ language: 'de-DE', secondarySets: 'half' })
  for (const name of ['Brust', 'Trizeps']) await api.post('/api/groups').send({ name })
  await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1, 2], secondaryGroupIds: [2] })
  await api.post('/api/plan').send({ weekday: 5, exerciseId: 1, sets: '3', reps: '8', notes: '', optional: false })
  await api.put('/api/days/2026-12-16/exercises/1').send({ setsDone: 13 })
  setLanguage('de-DE')
  const training = render(<TrainingPage today="2026-12-16" />)
  const row = await screen.findByRole('row', { name: /^Trizeps/ })
  expect(row).toHaveTextContent('6,5 / 8')
  expect(row).toHaveTextContent('+1,5 geplant')
  training.unmount()

  render(<HistoryPage today="2026-12-16" />)
  expect(await screen.findByRole('cell', { name: 'Trizeps, Woche ab 14. Dez.: 6,5 Sätze' })).toHaveTextContent('6,5')
})

test('the hang timer in German', async () => {
  await seedWednesday()
  setLanguage('de-DE')
  render(<TrainingPage today="2026-12-16" />)
  const row = await screen.findByRole('listitem', { name: 'Hängen' })
  await userEvent.click(within(row).getByRole('button', { name: /^Hängen/ }))
  const card = within(screen.getByRole('listitem', { name: 'Hängen' }))
  await userEvent.click(card.getByRole('button', { name: 'Timer' }))

  const sheet = within(await screen.findByRole('dialog'))
  expect(sheet.getByText('10 s hängen, 3:00 Pause')).toBeInTheDocument()
  expect(sheet.getByText('Satz 1 von 3')).toBeInTheDocument()
  await userEvent.click(sheet.getByRole('button', { name: 'Start' }))
  expect(sheet.getByText('Mach dich bereit')).toBeInTheDocument()
  await userEvent.click(sheet.getByRole('button', { name: 'Jetzt starten' }))
  expect(sheet.getByText('Hängen')).toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Loslassen' })).toBeInTheDocument()
})

test('a rest day in German names the next planned weekday', async () => {
  await seedWednesday()
  setLanguage('de-DE')
  render(<TrainingPage today="2026-12-17" />)
  expect(await screen.findByText('Ruhetag')).toBeInTheDocument()
  expect(await screen.findByText('Als Nächstes: Mittwoch, Klimmzüge, Hängen')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Do., 17. Dez.' })).toBeInTheDocument()
})

test('the Training heading in en-US', async () => {
  await seedWednesday()
  setLanguage('en-US')
  render(<TrainingPage today="2026-12-16" />)
  expect(await screen.findByRole('heading', { name: 'Wed, Dec 16' })).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Up next' })).toBeInTheDocument()
})
