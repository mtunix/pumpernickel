import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { addDays } from '../common/dates.ts'
import { HistoryPage } from '../history/HistoryPage.tsx'
import { ProfilePage } from '../body/ProfilePage.tsx'
import { personalKey } from '../common/person.ts'
import { showTestPerson, startTestApi } from '../testing/test-api.ts'
import { TodayOverview } from '../today/TodayOverview.tsx'

const person = { validFrom: '2026-09-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

/**
 * Profile (cut until 3 Nov, then maintain), weigh-ins losing 0.05 kg a day, and 2,600 kcal (170 g protein) logged and
 * marked complete each day from logFrom to 15 Nov: with 28 such days the estimate is 2,600 + 0.05 × 7,700 = 2,985.
 */
async function seed(logFrom = '2026-10-19') {
  const api = startTestApi()
  await api.put('/api/profile').send(person)
  await api.put('/api/profile').send({ ...person, validFrom: '2026-11-04', goal: 'maintain' })
  for (let date = '2026-10-05'; date <= '2026-11-16'; date = addDays(date, 1)) {
    const day = Math.round((Date.parse(date) - Date.parse('2026-09-01')) / 864e5)
    await api.put(`/api/weights/${date}`).send({ kg: Math.round((85 - 0.05 * day) * 1000) / 1000 })
  }
  for (let date = logFrom; date <= '2026-11-15'; date = addDays(date, 1)) {
    if (date === '2026-11-12') continue // one day not logged
    await api.post(`/api/days/${date}/diary`).send({ meal: 'lunch', quick: { name: 'Food', nutrients: { kcal: 2600, protein: 170 } } })
    await api.put(`/api/days/${date}/status`).send({ complete: date !== '2026-11-11' })
  }
  return api
}

test('History shows kcal per day against the target, with unlogged days marked', async () => {
  await seed()
  render(<HistoryPage today="2026-11-16" />)

  const nutrition = await screen.findByRole('region', { name: 'Nutrition' })
  expect(await within(nutrition).findByRole('img', { name: 'kcal eaten per day against the target' })).toBeInTheDocument()
  const days = within(nutrition).getByRole('table', { name: 'Days' })
  const rows = within(days).getAllByRole('row')
  expect(rows).toHaveLength(23) // header + 26 Oct to today
  expect(rows[1]).toHaveTextContent('Mon 16 Nov–') // today, nothing logged yet
  expect(rows[1]).toHaveTextContent('nothing logged')
  expect(rows[5]).toHaveTextContent('Thu 12 Nov–')
  expect(rows[6]).toHaveTextContent(/Wed 11 Nov2,6002,\d{3}170 g, target hit ✓not marked complete/)
})

test('History shows weekly averages, the adaptive estimate per week and the diet phases', async () => {
  await seed()
  render(<HistoryPage today="2026-11-16" />)

  const averages = await screen.findByRole('table', { name: 'Averages 9–15 Nov' })
  expect(screen.getByText('6 of 7 days logged · 5 complete · protein target hit on 6')).toBeInTheDocument()
  expect(within(averages).getByRole('row', { name: /^kcal/ })).toHaveTextContent(/kcal2,6002,\d{3}/)
  expect(within(averages).getByRole('row', { name: /^Fibre/ })).toHaveTextContent('Fibre0 g≥ 30 g')
  await userEvent.click(screen.getByRole('button', { name: 'Previous week' }))
  expect(screen.getByRole('table', { name: 'Averages 2–8 Nov' })).toBeInTheDocument()

  expect(screen.getByRole('img', { name: 'Adaptive estimate and formula base per week' })).toBeInTheDocument()
  const tdee = screen.getByRole('table', { name: 'Adaptive TDEE per week' })
  expect(within(tdee).getAllByRole('row')[2]).toHaveTextContent(/9–15 Nov2,9852,\d{3}/)
  expect(within(tdee).getAllByRole('row')[4]).toHaveTextContent(/26 Oct – 1 Nov–2,\d{3}/) // 14 days logged by then

  const phases = screen.getByRole('list', { name: 'Diet phases' })
  expect(
    within(phases)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Maintainsince 4 Nov · 2 wk', 'Cut −0.5 % / week1 Sept – 3 Nov · 9 wk'])

  await userEvent.click(screen.getByRole('tab', { name: '12 weeks' }))
  expect(await screen.findByRole('table', { name: 'Averages 2–8 Nov' })).toBeInTheDocument() // still the picked week
  expect(await within(screen.getByRole('table', { name: 'Days' })).findAllByRole('row')).toHaveLength(79) // 31 Aug to 16 Nov
})

test('the profile page shows the estimate and accepts it as a new version', async () => {
  await seed('2026-10-18')
  render(<ProfilePage today="2026-11-17" />)

  expect(await screen.findByText(/estimated TDEE/)).toBeInTheDocument()
  expect(screen.getByText(/As your base:/)).toHaveTextContent(/As your base: 2,\d{3} kcal/)
  expect(screen.getByText(/Your base now:/)).toHaveTextContent('BMR × PAL')
  await userEvent.click(screen.getByRole('button', { name: 'Use this estimate' }))
  expect(await screen.findByRole('status')).toHaveTextContent(/From today your base is 2,\d{3} kcal\./)
  expect(screen.queryByRole('button', { name: 'Use this estimate' })).not.toBeInTheDocument() // it is the one in use
  expect(screen.getByText(/Your base now:/)).toHaveTextContent('accepted estimate')
  expect(await screen.findByDisplayValue('accepted estimate')).toBeInTheDocument() // the form reloaded

  await userEvent.click(screen.getByRole('button', { name: 'Back to formula' }))
  expect(await screen.findByText('From today your base is BMR × PAL again.')).toBeInTheDocument()
})

test('the profile page says why there is no estimate yet', async () => {
  await seed('2026-11-07')
  render(<ProfilePage today="2026-11-17" />)
  expect(await screen.findByText('No estimate yet. Needs 21 days of logging, have 10.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Use this estimate' })).not.toBeInTheDocument()
})

test("Today shows the weekly check-in on Mondays until it is closed (the person's own, on this device); History opens it again", async () => {
  localStorage.clear()
  const api = await seed()
  // Supplements last week: among the days due, as needed in days.
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule' })
  await api.post('/api/supplements').send({ name: 'Magnesium', dose: 300, unit: 'mg', schedule: 'optional' })
  await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg', schedule: 'weekdays', weekdays: [6, 7] })
  await api.post('/api/supplements/1/period').send({ from: '2026-11-09', to: '2026-11-13' })
  for (const date of ['2026-11-10', '2026-11-12']) await api.put(`/api/supplements/2/intake/${date}`).send({})
  await api.put('/api/supplements/3/intake/2026-11-14').send({})
  const me = await showTestPerson(api)
  const { unmount } = render(<TodayOverview today="2026-11-16" onOpenProfile={() => {}} onOpenTraining={() => {}} />)

  const checkIn = await screen.findByRole('region', { name: 'Weekly check-in' })
  expect(within(checkIn).getByLabelText('Supplements last week')).toHaveTextContent('Omega-3 5/7Magnesium 2 daysZinc 1/2')
  expect(checkIn).toHaveTextContent('Last week, 9–15 Nov')
  expect(checkIn).toHaveTextContent('−0.35 kg (−0.43 %) in 7 days')
  expect(checkIn).toHaveTextContent('Planned: keep it')
  expect(checkIn).toHaveTextContent(/Ø 2,600 kcal of Ø 2,\d{3} target/)
  expect(checkIn).toHaveTextContent('Target hit on 6 of 6 logged days')
  expect(checkIn).toHaveTextContent('6 of 7 days logged, 5 marked complete')
  expect(checkIn).toHaveTextContent('Your adaptive estimate differs from your base by more than 100 kcal.2,985 kcal estimated TDEE')
  expect(within(checkIn).getByRole('button', { name: 'Use this estimate' })).toBeInTheDocument()

  await userEvent.click(within(checkIn).getByRole('button', { name: 'Close check-in' }))
  expect(screen.queryByRole('region', { name: 'Weekly check-in' })).not.toBeInTheDocument()
  unmount()
  render(<TodayOverview today="2026-11-16" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  await screen.findByText('kcal left today')
  expect(screen.queryByRole('region', { name: 'Weekly check-in' })).not.toBeInTheDocument()
  unmount()

  render(<HistoryPage today="2026-11-16" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Weekly check-in' }))
  expect(await screen.findByRole('region', { name: 'Weekly check-in' })).toBeInTheDocument()
  expect(localStorage.getItem(personalKey(me.id, 'check-in-dismissed'))).toBeNull()
})

test('no check-in on other days', async () => {
  await seed()
  render(<TodayOverview today="2026-11-17" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  await screen.findByText('kcal left today')
  expect(screen.queryByRole('region', { name: 'Weekly check-in' })).not.toBeInTheDocument()
})

test('a new user (no profile, nothing logged) gets a kcal axis in kcal, not 0–1.5', async () => {
  startTestApi()
  render(<HistoryPage today="2026-11-16" />)
  const chart = await screen.findByRole('img', { name: 'kcal eaten per day against the target' })
  expect([...chart.querySelectorAll('text')].map((text) => text.textContent).slice(0, 4)).toEqual(['0', '500', '1k', '1.5k'])
})
