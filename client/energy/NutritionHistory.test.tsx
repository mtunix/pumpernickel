import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { addDays } from '../common/dates.ts'
import { HistoryPage } from '../history/HistoryPage.tsx'
import { ProfilePage } from '../body/ProfilePage.tsx'
import { WeekReview } from '../training/WeekReview.tsx'
import { CheckInCard } from './CheckInCard.tsx'
import type { NutritionHistory as History } from './history-types.ts'
import { TdeeChart } from './NutritionCharts.tsx'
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

test('a diet phase since an earlier year says so', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ ...person, validFrom: '2025-12-20' })
  render(<HistoryPage today="2026-01-16" />)
  expect(await screen.findByRole('list', { name: 'Diet phases' })).toHaveTextContent('since 20 Dec 2025 · 4 wk')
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

test('the check-in closed on one Monday is there on the next, with the app open all week', async () => {
  localStorage.clear()
  const api = startTestApi()
  for (const date of ['2026-11-10', '2026-11-17'])
    await api.post(`/api/days/${date}/diary`).send({ meal: 'lunch', quick: { name: 'Soup', nutrients: { kcal: 300 } } })
  const on = (today: string) => <TodayOverview today={today} onOpenProfile={() => {}} onOpenTraining={() => {}} date={today} />
  const { rerender } = render(on('2026-11-16'))
  await userEvent.click(await screen.findByRole('button', { name: 'Close check-in' }))
  rerender(on('2026-11-17'))
  rerender(on('2026-11-23'))
  expect(await screen.findByRole('region', { name: 'Weekly check-in' })).toHaveTextContent('Last week, 16–22 Nov')
})

test("the estimate accepted in the check-in: the day's target follows, on Today and in History", async () => {
  localStorage.clear()
  const api = await seed()
  const { unmount } = render(<TodayOverview today="2026-11-16" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Use this estimate' }))
  // maintaining, nothing else to take off: the target is the estimate (2,985)
  await waitFor(() => expect(screen.getByText('Target').nextElementSibling).toHaveTextContent('2,985'))
  unmount()

  await api.post('/api/adaptive-tdee/2026-11-16/formula').send({})
  render(<HistoryPage today="2026-11-16" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Weekly check-in' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Use this estimate' }))
  const today = () => within(screen.getByRole('table', { name: 'Days' })).getAllByRole('row')[1]
  await waitFor(() => expect(today()).toHaveTextContent('Mon 16 Nov–2,985'))
})

test('no check-in on Today about a week with nothing in it, as on the first Monday with the app', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-16', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await api.put('/api/weights/2026-11-16').send({ kg: 80 })
  await api.post('/api/setup/starter').send({ template: 'full-body' })
  render(<TodayOverview today="2026-11-16" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  expect(await screen.findByText('kcal left today')).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Weekly check-in' })).not.toBeInTheDocument()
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

test('the axis of the estimate names its ticks as they are: 2.25k, not 2.3k', () => {
  const week = (to: string, tdee: number, formulaBase: number) => ({ start: to, end: to, formulaBase, adaptive: { to, tdee } })
  const weeks = [week('2026-11-08', 2050, 2690), week('2026-11-15', 2400, 2700)] as unknown as History['weeks']
  render(<TdeeChart weeks={weeks} />)
  const texts = [...screen.getByRole('img').querySelectorAll('text')].map((text) => text.textContent)
  expect(texts.filter((text) => text?.endsWith('k'))).toEqual(['2k', '2.25k', '2.5k', '2.75k'])
})

describe("the check-in's training", () => {
  /** Dips (1, Chest, with kg) and squats (2, Legs, reps): a profile with this goal, and 5 squats on six Mondays to 9 Nov. */
  async function trained(goal: 'cut' | 'maintain') {
    const api = startTestApi()
    await api.put('/api/profile').send({ ...person, goal })
    await api.put('/api/weights/2026-11-09').send({ kg: 80 })
    for (const name of ['Chest', 'Legs']) await api.post('/api/groups').send({ name })
    await api.post('/api/exercises').send({ name: 'Dips', groupIds: [1] })
    await api.post('/api/exercises').send({ name: 'Squats', groupIds: [2] })
    await api.put('/api/exercises/1').send({ name: 'Dips', groupIds: [1], measure: 'reps', track: 'weighted', archived: false })
    await api.put('/api/exercises/2').send({ name: 'Squats', groupIds: [2], measure: 'reps', track: 'amount', archived: false })
    const log = async (date: string, id: number, setsDone: number, set: object) => {
      await api.put(`/api/days/${date}/exercises/${id}`).send({ setsDone })
      await api.put(`/api/days/${date}/exercises/${id}/sets/1`).send(set)
    }
    await api.post('/api/plan').send({ weekday: 1, exerciseId: 2, sets: '4', reps: '4–8', notes: '', optional: false })
    for (let date = '2026-10-05'; date <= '2026-11-09'; date = addDays(date, 7)) await log(date, 2, 4, { reps: 5 })
    await log('2026-11-02', 1, 4, { reps: 10, weightKg: 20 })
    await log('2026-11-11', 1, 9, { reps: 10, weightKg: 22.5 })
    return log
  }
  const row = async () => {
    render(<CheckInCard today="2026-11-16" />)
    return screen.findByLabelText('Training last week')
  }

  test('the days, the groups below the zone, new bests; a stall is holding while losing weight', async () => {
    await trained('cut')
    const training = await row()
    expect(training).toHaveTextContent('2 days, 1 planned')
    expect(training).toHaveTextContent('Below 8 sets: Legs 4')
    expect(training).not.toHaveTextContent('Chest')
    await vi.waitFor(() => expect(training).toHaveTextContent('New bests: Dips 10 × 22.5 kg'))
    expect(training).toHaveTextContent('Held while losing weight: Squats, 5 sessions')
  })

  test('no progress, with another goal', async () => {
    await trained('maintain')
    expect(await row()).toHaveTextContent('No progress: Squats, 5 sessions')
  })

  test('no progress, with a lift that got weaker while losing weight', async () => {
    const log = await trained('cut')
    await log('2026-11-04', 1, 4, { reps: 5, weightKg: 23 })
    expect(await row()).toHaveTextContent('No progress: Squats, 5 sessions')
  })

  test('of many groups, new bests and stalls the first three, the others counted', async () => {
    startTestApi()
    const groups = [5, 0, 7, 2.5].map((setsDone, i) => ({ id: i, name: `Group ${i}`, setsDone, setsPlanned: 0 }))
    const set = { reps: 5, weightKg: null, easierReps: null, timedReps: null, bands: null, setting: null }
    const bests = ['Curls', 'Dips', 'Rows', 'Squats', 'Thrusts'].map((name, i) => ({ ...set, exerciseId: 90 + i, name }))
    const stalled = [4, 6, 4, 5].map((sessions, i) => ({ exerciseId: 95 + i, name: `Lift ${i}`, sessions, since: '2026-10-05' }))
    render(<WeekReview review={{ days: { done: 5, planned: 4 }, groups, bests, stalled, weaker: false }} losing={false} />)
    const training = screen.getByLabelText('Training last week')
    expect(training).toHaveTextContent('5 days, 4 planned')
    expect(training).toHaveTextContent('Below 8 sets: Group 1 0, Group 3 2.5, Group 0 5 and 1 more')
    expect(training).toHaveTextContent('No progress: Lift 1, 6 sessions; Lift 3, 5 sessions; Lift 0, 4 sessions and 1 more')
    await vi.waitFor(() => expect(training).toHaveTextContent('New bests: Curls, Dips, Rows and 2 more'))
  })

  test('no row without sets or a plan that week', async () => {
    const api = startTestApi()
    await api.put('/api/profile').send(person)
    render(<CheckInCard today="2026-11-16" />)
    expect(await screen.findByText('Logging')).toBeInTheDocument()
    expect(screen.queryByText('Training')).not.toBeInTheDocument()
  })
})
