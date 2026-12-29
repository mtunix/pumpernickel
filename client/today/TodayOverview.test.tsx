import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { startTestApi } from '../testing/test-api.ts'
import { holdRequests } from '../testing/test-requests.ts'
import { TodayOverview } from './TodayOverview.tsx'
import { setWaistEvery } from '../body/waist-setting.ts'
import { goalLines } from '../body/WeightCard.tsx'

/**
 * Profile and 80 kg all week: target 2,010 kcal on 10 Nov without activities (see server/energy/energy-api.test.ts).
 */
async function seed() {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  for (let day = 3; day <= 9; day++) await api.put(`/api/weights/2026-11-0${day}`).send({ kg: 80 })
  return api
}

function renderToday(props: { onOpenProfile?: () => void } = {}) {
  render(<TodayOverview today="2026-11-10" onOpenProfile={props.onOpenProfile ?? (() => {})} onOpenTraining={() => {}} />)
}

test('asks for the profile before showing numbers', async () => {
  startTestApi()
  const onOpenProfile = vi.fn()
  renderToday({ onOpenProfile })

  await userEvent.click(await screen.findByRole('button', { name: 'Set up profile' }))
  expect(onOpenProfile).toHaveBeenCalled()
  expect(screen.queryByText('kcal left today')).not.toBeInTheDocument()
  expect(screen.getByText('No weigh-ins yet.')).toBeInTheDocument()
})

test('shows kcal left, target, macros, nutrient limits, the week and the current weight', async () => {
  await seed()
  renderToday()

  expect(await screen.findByText('kcal left today')).toBeInTheDocument()
  expect(screen.getByText('2,010', { selector: 'p' })).toBeInTheDocument()
  expect(screen.getByLabelText('This week')).toHaveTextContent('14,070 kcal left this week · 0 of 14,070')
  expect(screen.getByText('0 / 160 g')).toBeInTheDocument() // protein 2 g/kg
  expect(screen.getByText('0 / 64 g')).toBeInTheDocument() // fat 0.8 g/kg
  // The base and the nutrient limits are folded away until asked for.
  expect(screen.queryByLabelText('Nutrients')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Show details' }))
  expect(screen.getByText('BMR 1,750 × 1.4 = 2,450 − 440 deficit')).toBeInTheDocument()
  const nutrients = screen.getByLabelText('Nutrients')
  expect(nutrients).toHaveTextContent('Fibre0 / ≥ 30 g')
  expect(nutrients).toHaveTextContent('Salt0 / ≤ 6 g')
  expect(nutrients).toHaveTextContent('Sugar0 / ≤ 50 g')
  expect(screen.getByText('80.0 kg')).toBeInTheDocument()
  expect(screen.getByText('7-day average')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Meals' })).toBeInTheDocument()
})

test('folded details still say which nutrient limit is exceeded', async () => {
  const api = await seed()
  await api.post('/api/days/2026-11-10/diary').send({ meal: 'snacks', quick: { name: 'Gummy bears', nutrients: { kcal: 340, sugar: 60, salt: 7 } } })
  renderToday()

  expect(await screen.findByText('Over the limit: sugar, salt')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Show details' }))
  expect(screen.queryByText('Over the limit: sugar, salt')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Nutrients')).toHaveTextContent('Sugar60 / ≤ 50 g')
})

test('supplements come right after the numbers, above the weight and the meals', async () => {
  const api = await seed()
  await api.post('/api/supplements').send({ name: 'Vitamin D3', dose: 1000, unit: 'IU' })
  renderToday()

  const supplements = await screen.findByRole('heading', { name: 'Supplements' })
  const weight = screen.getByRole('heading', { name: 'Weight' })
  expect(screen.getByText('kcal left today').compareDocumentPosition(supplements)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(supplements.compareDocumentPosition(weight)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})

test('a quick weigh-in is saved, can be changed and deleted', async () => {
  const api = await seed()
  renderToday()

  await userEvent.type(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' }), '73')
  await userEvent.click(screen.getByRole('button', { name: 'Weigh in' }))
  expect(await screen.findByText('79.0 kg')).toBeInTheDocument() // (6 × 80 + 73) / 7 days 4–10 Nov
  expect((await api.get('/api/weight/2026-11-10')).body.weighIn).toBe(73)

  const field = screen.getByRole('textbox', { name: 'Weigh-in (kg)' })
  expect(field).toHaveValue('73')
  await userEvent.clear(field)
  await userEvent.type(field, '80,0')
  await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  expect(await screen.findByText('80.0 kg')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Delete weigh-in' }))
  expect(await screen.findByRole('button', { name: 'Weigh in' })).toBeInTheDocument()
  expect((await api.get('/api/weight/2026-11-10')).body.weighIn).toBeNull()
})

test('lists the activities from training; their minutes can be corrected and reset', async () => {
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Bench press', groupIds: [] })
  await api.put('/api/days/2026-11-10/exercises/1').send({ setsDone: 4 })
  renderToday()

  const training = await screen.findByRole('region', { name: 'From training' })
  const minutes = within(training).getByRole('textbox', { name: /^Minutes of Resistance/ })
  expect(minutes).toHaveValue('12')
  expect(within(training).getByText('Bench press')).toBeInTheDocument()
  expect(within(training).getByText('40 kcal')).toBeInTheDocument()
  expect(screen.getByText('+20')).toBeInTheDocument() // 50 % credited

  await userEvent.clear(minutes)
  await userEvent.type(minutes, '30{Enter}')
  expect(await within(training).findByText('100 kcal')).toBeInTheDocument()
  expect(within(training).getByText(/from sets: 12 min/)).toBeInTheDocument()

  await userEvent.click(within(training).getByRole('button', { name: /^Reset minutes/ }))
  expect(await within(training).findByText('40 kcal')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'From training' })).getByRole('textbox', { name: /^Minutes of/ })).toHaveValue('12')
})

test("today's plan not logged yet shows as Planned, counted in the target, until it is logged", async () => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true })
  vi.setSystemTime(new Date('2026-11-10T08:00:00Z')) // the server's today: Tuesday
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const api = await seed()
  await api.post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
  await api.put('/api/training-activities/1').send({ activityCode: '15537', minutesPerSet: 90 })
  await api.post('/api/plan').send({ weekday: 2, exerciseId: 1, sets: '1', reps: '', notes: '', optional: false, minutes: 165 })
  renderToday()

  // 165 min at 5.8 MET and 80 kg: 1,056 kcal, 50 % credited.
  const planned = await screen.findByRole('region', { name: 'Planned today' })
  expect(within(planned).getByText('Bouldering')).toBeInTheDocument()
  expect(within(planned).getByText('165 min')).toBeInTheDocument()
  expect(within(planned).getByText('~1056 kcal')).toBeInTheDocument() // as the card writes kcal (kcalText)
  expect(screen.getByText('+528')).toBeInTheDocument()
  expect(screen.getByText('2,538', { selector: 'p' })).toBeInTheDocument() // 2,010 + 528 left
  await userEvent.click(screen.getByRole('button', { name: 'Show details' }))
  expect(screen.getByText('Planned, until logged: 50 % of ~1,056 kcal counted')).toBeInTheDocument()

  await api.put('/api/days/2026-11-10/exercises/1').send({ setsDone: 1 })
  cleanup()
  renderToday()
  const training = await screen.findByRole('region', { name: 'From training' })
  expect(within(training).getByRole('textbox', { name: /^Minutes of Rock climbing/ })).toHaveValue('165')
  expect(screen.queryByRole('region', { name: 'Planned today' })).not.toBeInTheDocument()
  expect(screen.queryByText('Planned')).not.toBeInTheDocument()
  expect(screen.getByText('+528')).toBeInTheDocument() // now under Activities
  expect(screen.getByText('2,538', { selector: 'p' })).toBeInTheDocument() // the same target, now logged
})

test('adds an activity from the Compendium and deletes it', async () => {
  await seed()
  renderToday()

  await userEvent.click(await screen.findByRole('button', { name: 'Add activity' }))
  // The curated list shows before anything is typed.
  expect(await screen.findByRole('button', { name: /Rock climbing, free boulder/ })).toBeInTheDocument()
  await userEvent.type(screen.getByRole('textbox', { name: 'Search activities' }), 'yoga power')
  await userEvent.click(await screen.findByRole('button', { name: /^Yoga, Power/ }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Minutes' }), '45')
  await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'morning')
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))

  const added = await screen.findByRole('list', { name: 'Added activities' })
  expect(added).toHaveTextContent('Yoga, Power45 min · 180 kcal · morning') // (4 − 1) × 80 × 0.75
  expect(screen.getByText('2,100', { selector: 'p' })).toBeInTheDocument() // 2,010 + 90

  await userEvent.click(within(added).getByRole('button', { name: 'Delete Yoga, Power' }))
  expect(await screen.findByText('No activities.')).toBeInTheDocument()
})

test('the activity search says "Nothing found." only once it is answered', async () => {
  await seed()
  renderToday()
  const searching = holdRequests((request) => request.startsWith('GET /api/activities/search'))
  await userEvent.click(await screen.findByRole('button', { name: 'Add activity' }))
  await searching.sent(1)
  expect(screen.queryByText('Nothing found.')).not.toBeInTheDocument()
  await userEvent.type(screen.getByRole('textbox', { name: 'Search activities' }), 'q')
  await searching.release()
  await searching.release()
  await userEvent.type(screen.getByRole('textbox', { name: 'Search activities' }), 'qq')
  await searching.release()
  await searching.release()
  expect(await screen.findByText('Nothing found.')).toBeInTheDocument()
})

describe('the focus, when what had it goes', () => {
  test('a weigh-in saved or deleted: on the button that is there then', async () => {
    await seed()
    renderToday()
    await userEvent.type(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' }), '80')
    await userEvent.click(screen.getByRole('button', { name: 'Weigh in' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Update' })).toHaveFocus())
    await userEvent.click(screen.getByRole('button', { name: 'Delete weigh-in' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Weigh in' })).toHaveFocus())
  })

  test('the waist saved: on its button, or on the folded weight card', async () => {
    const api = await seed()
    const measure = async (cm: string) => {
      await userEvent.type(await screen.findByRole('textbox', { name: 'Waist (cm)' }), cm)
      await userEvent.click(within(screen.getByRole('group', { name: 'Waist' })).getByRole('button', { name: 'Save' }))
    }
    renderToday()
    await measure('90')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change waist' })).toHaveFocus())
    cleanup()

    await api.delete('/api/waist/2026-11-10').set('X-Pumpernickel', '1')
    await api.put('/api/weights/2026-11-10').send({ kg: 80 })
    renderToday()
    await measure('90')
    await waitFor(() => expect(screen.getByRole('button', { name: /weighed in/ })).toHaveFocus())
  })

  test('an entry deleted: on the + of its meal', async () => {
    const api = await seed()
    await api.post('/api/days/2026-11-10/diary').send({ meal: 'dinner', quick: { name: 'Pizza', nutrients: { kcal: 900 } } })
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: /Pizza/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('Pizza')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Add to Dinner' })).toHaveFocus()
  })

  test('a supplement taken: on its chip; the last one: on the folded card', async () => {
    const api = await seed()
    await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule' })
    await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg' })
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'Omega-3: not taken' }))
    expect(screen.getByRole('button', { name: 'Omega-3: taken' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Zinc: not taken' }))
    expect(screen.getByRole('button', { name: 'Show supplements' })).toHaveFocus()
  })

  test('a supplement tapped: the page stays where it is; by keyboard its chip comes into view', async () => {
    const api = await seed()
    for (const name of ['Omega-3', 'Zinc', 'Iron']) await api.post('/api/supplements').send({ name, dose: 1, unit: 'capsule' })
    renderToday()
    await screen.findByRole('button', { name: 'Omega-3: not taken' })
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    // (a tap that focuses nothing: to jsdom every focus is a keyboard's, :focus-visible)
    fireEvent.click(screen.getByRole('button', { name: 'Omega-3: not taken' }))
    expect(screen.getByRole('button', { name: 'Omega-3: taken' })).toHaveFocus()
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
    screen.getByRole('button', { name: 'Zinc: not taken' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Zinc: taken' })).toHaveFocus()
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: false })
  })
})

test('switches days', async () => {
  await seed()
  renderToday()
  await screen.findByText('kcal left today')

  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(screen.getByRole('heading', { name: 'Monday 9 November' })).toBeInTheDocument()
  expect(await screen.findByText('80.0 kg')).toBeInTheDocument()
  // Only today says "today", and only its week "this week".
  expect(screen.getByText('kcal left')).toBeInTheDocument()
  expect(screen.getByLabelText('This week')).toHaveTextContent('left this week')
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(await screen.findByLabelText('That week')).toHaveTextContent('left that week')
  await userEvent.click(screen.getByRole('button', { name: 'Today' }))
  expect(screen.getByRole('heading', { name: 'Tuesday 10 November' })).toBeInTheDocument()
  expect(await screen.findByText('kcal left today')).toBeInTheDocument()
})

test('another day starts with the weight card folded and no waist form', async () => {
  const api = await seed()
  for (const date of ['2026-11-09', '2026-11-10']) {
    await api.put(`/api/weights/${date}`).send({ kg: 80 })
    await api.put(`/api/waist/${date}`).send({ cm: 85 })
  }
  renderToday()
  await userEvent.click(await screen.findByRole('button', { name: /weighed in/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Change waist' }))
  expect(screen.getByRole('textbox', { name: 'Waist (cm)' })).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  await userEvent.click(await screen.findByRole('button', { name: /weighed in/ }))
  expect(screen.getByRole('button', { name: 'Change waist' })).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Waist (cm)' })).not.toBeInTheDocument()
})

test("a day back from one that could not be read starts without that one's open form of a supplement", async () => {
  const api = await seed()
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule' })
  const through = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    url === '/api/energy/2026-11-11'
      ? new Response('{"error":"broken"}', { status: 500, headers: { 'Content-Type': 'application/json' } })
      : through(url, init),
  )
  renderToday()
  await screen.findByRole('button', { name: 'Omega-3: not taken' })
  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  await screen.findByRole('button', { name: 'Try again' })
  await userEvent.click(await screen.findByRole('button', { name: /^Other amount of Omega-3/ }))
  expect(screen.getByRole('textbox', { name: /Omega-3/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(await screen.findByRole('button', { name: 'Omega-3: not taken' })).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: /Omega-3/ })).not.toBeInTheDocument()
})

test('quick taps on the arrows: a slower answer for a day already left does not blank the day shown', async () => {
  await seed()
  renderToday()
  await screen.findByText('kcal left today')
  const fetchToApi = globalThis.fetch
  const slow = (url: string) => url.includes('2026-11-09') // the day passed on the way: its answers come last
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (slow(url)) await new Promise((resolve) => setTimeout(resolve, 300))
    return fetchToApi(url, init)
  })
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  await userEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(screen.getByRole('heading', { name: 'Sunday 8 November' })).toBeInTheDocument()
  await new Promise((resolve) => setTimeout(resolve, 500)) // the answers for the 9th have arrived
  expect(screen.getByText('kcal left')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Breakfast' })).toBeInTheDocument()
})

test('shows the goal weight with when it is reached', async () => {
  const api = await seed()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180, goalWeightKg: 79 })
  renderToday()

  // 0.5 % a week from 80 kg: ln(79 / 80) / ln(0.995) = 2.5 weeks = 18 days. Only 7 days of weigh-ins: no trend yet.
  expect(await screen.findByLabelText('Goal weight')).toHaveTextContent(
    'Goal 79.0 kg: 1.0 kg to go.Trend: needs 14 days of weigh-ins. Plan: −0.40 kg/week → around 28 Nov.',
  )
})

test('the goal lines give the year of a later arrival and say when a pace leads elsewhere', () => {
  const goal = { goalKg: 79, currentKg: 82.2, toGoKg: -3.2, reached: false }
  expect(goalLines({ ...goal, trend: { kgPerWeek: -0.42, date: '2027-01-09' }, plan: { kgPerWeek: 0.2, date: null } }, '2026-11-17')).toEqual([
    'Goal 79.0 kg: 3.2 kg to go.',
    'Trend: −0.42 kg/week → around 9 Jan 2027. Plan: +0.20 kg/week, not heading there.',
  ])
  expect(goalLines({ ...goal, trend: null, plan: { kgPerWeek: 0, date: null } }, '2026-11-17')[1]).toBe('Trend: needs 14 days of weigh-ins. Plan: maintain.')
  expect(goalLines({ ...goal, toGoKg: 0.3, reached: true, trend: null, plan: { kgPerWeek: -0.4, date: null } }, '2026-11-17')[0]).toBe('Goal 79.0 kg reached.')
})

test('supplements: a tap adds a step, minus takes one back, the pencil any amount; taken ones shrink to chips; all complete folds the card', async () => {
  const api = await seed()
  await api.post('/api/supplements').send({ name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  await api.post('/api/supplements').send({ name: 'Vitamin D3', dose: 1000, unit: 'IU' })
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1 })
  await api.post('/api/supplements/1/period').send({ from: '2026-10-13', to: '2026-11-09' }) // 4 weeks before
  renderToday()
  const card = within((await screen.findByRole('heading', { name: 'Supplements' })).closest('[data-slot=card]') as HTMLElement)
  const amountOf = async (i: number) => (await api.get('/api/supplements/day/2026-11-10')).body.items[i].amount

  expect(await card.findByText('0 of 3 complete')).toBeInTheDocument()
  expect(card.queryByRole('region', { name: 'Any time' })).not.toBeInTheDocument() // all at any time: no time named
  // 28 days of 5 g: full, as the day began, until today's dose is ticked.
  expect(card.getByLabelText('Creatine stores')).toHaveTextContent('Stores full · ≈ 1.0 kg water (of up to 1 kg)')
  expect(card.getByText('2 capsules, 1 capsule per tap')).toBeInTheDocument()
  // The weight card: 80 kg on the scale, of which the creatine water.
  expect(screen.getByLabelText('Creatine water')).toHaveTextContent('Incl. ≈ 1.0 kg creatine water · without it 79.0 kg, ±0.0 kg per week')

  await userEvent.click(card.getByRole('button', { name: 'Omega-3: not taken' }))
  expect(await card.findByText('0 of 3 complete · 1 partial')).toBeInTheDocument()
  expect(card.getByText('1 of 2 capsules · tap for the next')).toBeInTheDocument()
  expect(card.getByRole('button', { name: 'Omega-3: partly taken' })).toHaveAttribute('aria-pressed', 'mixed')
  expect(await amountOf(2)).toBe(1)
  await userEvent.click(card.getByRole('button', { name: 'Omega-3: partly taken' }))
  expect(await card.findByText('1 of 3 complete')).toBeInTheDocument()
  // Complete: a chip under the rest; its row (with the minus) only on a tap of the chip, which adds nothing.
  const taken = within(card.getByRole('region', { name: 'Taken' }))
  expect(taken.getByRole('button', { name: 'Omega-3: taken' })).toHaveTextContent('Omega-32 capsules')
  expect(card.queryByRole('button', { name: 'Take back one step of Omega-3' })).not.toBeInTheDocument()
  await userEvent.click(taken.getByRole('button', { name: 'Omega-3: taken' }))
  expect(card.getByRole('button', { name: 'Take back one step of Omega-3' })).toBeInTheDocument()
  await userEvent.click(taken.getByRole('button', { name: 'Omega-3: taken' }))
  expect(card.queryByRole('button', { name: 'Take back one step of Omega-3' })).not.toBeInTheDocument()
  expect(await amountOf(2)).toBe(2)

  await userEvent.click(card.getByRole('button', { name: 'Creatine: not taken' }))
  expect(await card.findByText('2 of 3 complete')).toBeInTheDocument()
  // Folded into a chip, the stores line says whose it is.
  expect(card.getByLabelText('Creatine stores')).toHaveTextContent(/^Creatine: Stores/)
  await userEvent.click(card.getByRole('button', { name: 'Other amount of Vitamin D3' }))
  const field = card.getByRole('textbox', { name: 'Amount of Vitamin D3 (IU)' })
  await userEvent.clear(field)
  await userEvent.type(field, '2000')
  await userEvent.click(card.getByRole('button', { name: 'Save' }))
  // All complete: folded to one line, opens on a tap.
  expect(await card.findByText('All 3 taken')).toBeInTheDocument()
  expect(card.queryByRole('button', { name: 'Creatine: taken' })).not.toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Show supplements' }))
  await userEvent.click(card.getByRole('button', { name: 'Vitamin D3: taken' }))
  expect(card.getByText('2,000 IU (usually 1,000 IU)')).toBeInTheDocument()
  expect(await amountOf(1)).toBe(2000)

  await userEvent.click(card.getByRole('button', { name: 'Omega-3: taken' }))
  await userEvent.click(card.getByRole('button', { name: 'Take back one step of Omega-3' }))
  expect(await card.findByText('2 of 3 complete · 1 partial')).toBeInTheDocument()
  expect(await amountOf(2)).toBe(1)
  await userEvent.click(card.getByRole('button', { name: 'Creatine: taken' }))
  await userEvent.click(card.getByRole('button', { name: 'Take back Creatine' }))
  expect(await card.findByText('1 of 3 complete · 1 partial')).toBeInTheDocument()
  expect(await amountOf(0)).toBeNull()
  // A fortnight after the last dose the stores are running down.
  expect((await api.get('/api/supplements/day/2026-11-23')).body.creatine[0]).toMatchObject({ taking: false, saturationPct: 34 })
})

test('supplements: quick taps on a slow connection count each step; the answer to an earlier one takes none back', async () => {
  const api = await seed()
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 4, step: 1, unit: 'capsule' })
  renderToday()
  const omega = () => screen.getByRole('button', { name: /^Omega-3:/ })
  await screen.findByRole('button', { name: /^Omega-3:/ })
  const saving = holdRequests((request) => request.startsWith('PUT /api/supplements/1/intake'))
  await userEvent.click(omega())
  await userEvent.click(omega())
  await saving.release()
  expect(omega()).toHaveTextContent('2 of 4 capsules')
  await userEvent.click(omega())
  await saving.release()
  await saving.release()
  expect(omega()).toHaveTextContent('3 of 4 capsules')
  expect((await api.get('/api/supplements/day/2026-11-10')).body.items[0].amount).toBe(3)
})

test('supplements by time of day: each time not complete under its name, Take all where two or more are open', async () => {
  const api = await seed()
  for (const [name, dose, unit, slot] of [
    ['Magnesium', 300, 'mg', 'bed'],
    ['Omega-3', 2, 'capsule', 'lunch'],
    ['Creatine', 5, 'g', 'waking'],
    ['Vitamin D3', 1000, 'IU', 'lunch'],
    ['Calcium', 500, 'mg', 'lunch'],
    ['Zinc', 10, 'mg', 'waking'],
  ] as const)
    await api.post('/api/supplements').send({ name, dose, unit, slot, ...(name === 'Omega-3' && { step: 1 }) })
  await api.put('/api/supplements/2/intake/2026-11-10').send({ amount: 1 }) // 1 of 2 capsules
  renderToday()
  const card = within((await screen.findByRole('heading', { name: 'Supplements' })).closest('[data-slot=card]') as HTMLElement)
  const namesIn = (time: string) =>
    within(card.getByRole('region', { name: time }))
      .getAllByRole('button', { name: /taken$/ })
      .map((b) => b.textContent)

  expect(await card.findByText('0 of 6 complete · 1 partial')).toBeInTheDocument()
  expect(card.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['On waking', 'Lunch', 'Before bed'])
  expect(namesIn('On waking')).toEqual(['Creatine5 g', 'Zinc10 mg'])
  expect(namesIn('Lunch')).toEqual(['Omega-31 of 2 capsules · tap for the next', 'Vitamin D31,000 IU', 'Calcium500 mg'])
  expect(within(card.getByRole('region', { name: 'Before bed' })).queryByRole('button', { name: /Take all/ })).not.toBeInTheDocument()

  await userEvent.click(card.getByRole('button', { name: 'Take all at Lunch' }))
  expect(await card.findByText('3 of 6 complete')).toBeInTheDocument()
  expect(card.queryByRole('region', { name: 'Lunch' })).not.toBeInTheDocument()
  const amounts = async () =>
    (await api.get('/api/supplements/day/2026-11-10')).body.items.map((s: { name: string; amount: number | null }) => `${s.name} ${s.amount}`)
  await vi.waitFor(async () => expect(await amounts()).toEqual(['Creatine null', 'Zinc null', 'Omega-3 2', 'Vitamin D3 1000', 'Calcium 500', 'Magnesium null']))
})

test('supplements not due today (as needed, training days, other weekdays) are shown with how often, counted once taken', async () => {
  const api = await seed() // 10 Nov is a Tuesday; no plan, so no training day
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule', slot: 'lunch' })
  await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg', slot: 'lunch', schedule: 'weekdays', weekdays: [2, 4] })
  await api.post('/api/supplements').send({ name: 'Iron', dose: 14, unit: 'mg', slot: 'lunch', schedule: 'weekdays', weekdays: [1, 3, 5] })
  await api.post('/api/supplements').send({ name: 'Magnesium', dose: 300, unit: 'mg', slot: 'lunch', schedule: 'optional' })
  await api.post('/api/supplements').send({ name: 'Creatine', dose: 5, unit: 'g', slot: 'lunch', schedule: 'training' })
  renderToday()
  const card = within((await screen.findByRole('heading', { name: 'Supplements' })).closest('[data-slot=card]') as HTMLElement)

  expect(await card.findByText('0 of 2 complete')).toBeInTheDocument()
  expect(
    within(card.getByRole('region', { name: 'Lunch' }))
      .getAllByRole('button', { name: /taken$/ })
      .map((b) => b.textContent),
  ).toEqual(['Omega-31 capsule', 'Zinc10 mg · Tue, Thu', 'Iron14 mg · Mon, Wed, Fri', 'Magnesium300 mg · as needed', 'Creatine5 g · training days'])
  // Take all takes the two due today.
  await userEvent.click(card.getByRole('button', { name: 'Take all at Lunch' }))
  expect(await card.findByText('All 2 taken')).toBeInTheDocument()
  await userEvent.click(card.getByRole('button', { name: 'Show supplements' }))
  await userEvent.click(card.getByRole('button', { name: 'Magnesium: not taken' }))
  expect(await card.findByText('All 3 taken')).toBeInTheDocument()
  const amounts = async () =>
    (await api.get('/api/supplements/day/2026-11-10')).body.items.map((s: { name: string; amount: number | null }) => `${s.name} ${s.amount}`)
  await vi.waitFor(async () => expect(await amounts()).toEqual(['Omega-3 1', 'Zinc 10', 'Iron null', 'Magnesium 300', 'Creatine null']))
})

test("a meal's time says when the meal was logged while supplements due there are open", async () => {
  const api = await seed()
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 1, unit: 'capsule', slot: 'lunch' })
  await api.post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg', slot: 'waking' })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-10T12:40:00+01:00'))
  try {
    await api.post('/api/days/2026-11-10/diary').send({ meal: 'lunch', quick: { name: 'Stew', nutrients: { kcal: 600 } } })
  } finally {
    vi.useRealTimers()
  }
  renderToday()
  const card = within((await screen.findByRole('heading', { name: 'Supplements' })).closest('[data-slot=card]') as HTMLElement)

  expect(await card.findByRole('heading', { name: 'Lunch' })).toBeInTheDocument()
  expect(within(card.getByRole('region', { name: 'Lunch' })).getByText('logged 12:40')).toBeInTheDocument()
  expect(within(card.getByRole('region', { name: 'On waking' })).queryByText(/logged/)).not.toBeInTheDocument()
})

test('a supplement opened from its chip, taken back and taken again, is a chip again', async () => {
  const api = await seed()
  await api.post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1 })
  await api.post('/api/supplements').send({ name: 'Vitamin D3', dose: 1000, unit: 'IU' }) // not taken: the card stays open
  await api.put('/api/supplements/1/intake/2026-11-10').send({ amount: 2 })
  renderToday()
  const card = within((await screen.findByRole('heading', { name: 'Supplements' })).closest('[data-slot=card]') as HTMLElement)

  await userEvent.click(await card.findByRole('button', { name: 'Omega-3: taken' }))
  await userEvent.click(card.getByRole('button', { name: 'Take back one step of Omega-3' }))
  await userEvent.click(await card.findByRole('button', { name: 'Omega-3: partly taken' }))
  expect(await card.findByText('1 of 2 complete')).toBeInTheDocument()
  expect(card.queryByRole('button', { name: 'Take back one step of Omega-3' })).not.toBeInTheDocument()
})

test('measurements of an earlier year say so', async () => {
  const api = startTestApi()
  await api.put('/api/weights/2025-12-20').send({ kg: 80 })
  await api.put('/api/waist/2025-12-20').send({ cm: 90, neckCm: 39 })
  render(<TodayOverview today="2026-01-09" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
  expect(await screen.findByText('7-day average until 20 Dec 2025')).toBeInTheDocument()
  const waist = within(screen.getByRole('group', { name: 'Waist' }))
  expect(await waist.findByText(/· 20 Dec 2025/)).toBeInTheDocument()
  expect(waist.getByText(/39 cm.*20 Dec 2025/)).toBeInTheDocument()
})

test('weight folds once weighed in and the waist measured in the last 7 days; it opens on a tap', async () => {
  const api = await seed()
  await api.put('/api/waist/2026-11-05').send({ cm: 85 })
  renderToday()
  // 10 Nov: not weighed in yet: open.
  expect(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' })).toBeVisible()
  await userEvent.type(screen.getByRole('textbox', { name: 'Weigh-in (kg)' }), '80')
  await userEvent.click(screen.getByRole('button', { name: 'Weigh in' }))
  const summary = await screen.findByRole('button', { name: /^80\.0 kg.*weighed in/ })
  expect(summary).toHaveTextContent('80.0 kg✓ weighed in 80.0 kg · waist 85 cm, 5 Nov')
  expect(screen.getByRole('textbox', { name: 'Weigh-in (kg)', hidden: true })).not.toBeVisible()
  await userEvent.click(summary)
  expect(screen.getByRole('textbox', { name: 'Weigh-in (kg)' })).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Fold weight' }))
  expect(screen.getByRole('button', { name: /weighed in/ })).toBeInTheDocument()
})

test("the waist due again: its field shows like the weight's, and the card folds once both are in", async () => {
  const api = await seed()
  await api.put('/api/waist/2026-11-03').send({ cm: 85 }) // a week ago
  renderToday()
  expect(await screen.findByRole('textbox', { name: 'Waist (cm)' })).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Waist (cm)' })).not.toHaveFocus() // (no keyboard over the page)
  expect(screen.queryByRole('button', { name: 'Measure waist' })).not.toBeInTheDocument()
  await userEvent.type(screen.getByRole('textbox', { name: 'Waist (cm)' }), '84')
  await userEvent.type(screen.getByRole('textbox', { name: 'Weigh-in (kg)' }), '80')
  await userEvent.click(screen.getByRole('button', { name: 'Weigh in' }))
  expect(await screen.findByRole('button', { name: 'Update' })).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Waist (cm)' })).toHaveValue('84') // (typed before the weigh-in was saved)
  await userEvent.click(within(screen.getByRole('group', { name: 'Waist' })).getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('button', { name: /weighed in/ })).toHaveTextContent('80.0 kg✓ weighed in 80.0 kg · waist 84 cm')
})

test.each([
  { every: 14, last: '2026-10-28', due: false }, // 13 days before
  { every: 14, last: '2026-10-27', due: true },
  { every: 28, last: '2026-10-14', due: false },
  { every: 28, last: '2026-10-13', due: true },
] as const)('asked for the waist every $every days, last measured $last: due $due', async ({ every, last, due }) => {
  const api = await seed()
  await api.put(`/api/waist/${last}`).send({ cm: 85 })
  await api.put('/api/weights/2026-11-10').send({ kg: 80 })
  setWaistEvery(every)
  renderToday()
  expect(await screen.findByRole('heading', { name: 'Weight' })).toBeVisible()
  expect(!!screen.queryByRole('textbox', { name: 'Waist (cm)' })).toBe(due)
  expect(!!screen.queryByRole('button', { name: /weighed in/ })).toBe(!due) // (the folded card)
})

test.each([
  ['measured a week ago', '2026-11-03'],
  ['never measured', null],
])('without measuring the waist, weight folds once weighed in and shows none (%s)', async (_, measured) => {
  const api = await seed()
  if (measured) await api.put(`/api/waist/${measured}`).send({ cm: 85 })
  setWaistEvery(null)
  renderToday()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Weigh-in (kg)' }), '80')
  expect(screen.queryByRole('group', { name: 'Waist' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Weigh in' }))
  const summary = await screen.findByRole('button', { name: /weighed in/ })
  expect(summary.textContent).toBe('80.0 kg✓ weighed in 80.0 kg')
  expect(screen.getByRole('textbox', { name: 'Weigh-in (kg)', hidden: true })).not.toBeVisible()
})

test.each(['the numbers', 'the supplements', 'the check-in', 'the waist', 'the meals'])(
  'what is below the date is shown at once, once %s came as the last: nothing moves under a finger',
  async (last) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 9, 12, 0)) // a Monday
    const paths = {
      'the numbers': '/energy/',
      'the supplements': '/supplements/day/',
      'the check-in': '/check-in/',
      'the waist': '/waist/',
      'the meals': '/diary',
    }
    const api = await seed()
    await api.post('/api/days/2026-11-05/diary').send({ meal: 'lunch', quick: { name: 'Soup', nutrients: { kcal: 300 } } }) // (for the check-in)
    const held = holdRequests((request) => request.startsWith('GET /api/') && request.includes(paths[last as keyof typeof paths]))
    render(<TodayOverview today="2026-11-09" onOpenProfile={() => {}} onOpenTraining={() => {}} />)
    await held.sent(1)
    await act(() => new Promise((resolve) => setTimeout(resolve, 400))) // (the others are there)
    const training = screen.getByRole('button', { name: "Today's training", hidden: true }) // (the last on the page)
    expect(training).not.toBeVisible()

    await held.release()
    expect(training).toBeVisible()
    for (const name of ['Weekly check-in', 'Meals']) expect(screen.getByRole('region', { name })).toBeVisible()
  },
)

test('what does not load does not keep the rest from being shown', async () => {
  await seed()
  const through = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    url.includes('/supplements/day/') ? Promise.reject(new TypeError('no connection')) : through(url, init),
  )
  renderToday()
  expect(await screen.findByRole('region', { name: 'Lunch' })).toBeVisible()
})
