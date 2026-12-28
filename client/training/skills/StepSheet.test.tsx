// The step sheet from a skill's page: the next step or one of two, the days and reps that go into the plan, a first step
// with its weekdays, a step back, and what it says afterwards.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { addDays, localToday } from '../../common/dates.ts'
import { setLanguage } from '../../i18n/index.ts'
import { notifySynced, setStatus } from '../../offline/status.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { answerSkills, type Trained } from '../../testing/test-skills.ts'
import type { Exercise } from '../types.ts'
import { SkillsPage } from './SkillsPage.tsx'
import { StepSheet } from './StepSheet.tsx'

afterEach(() => setStatus({ online: true, stale: false }))

const today = localToday()
const moved = (more = {}) => ({ exerciseId: 1, planId: 1, startsOn: today, holidayUntil: null, ...more })

/** The skill's page of a person who follows it, with library exercises in the plan on weekdays. */
async function openSkill(id: string, trained: Trained, onStep: Parameters<typeof answerSkills>[2] = {}) {
  const api = startTestApi()
  const planned = trained.planned ?? {}
  await api.post('/api/setup/starter').send({ exercises: Object.keys(planned) })
  const { body: exercises } = (await api.get('/api/exercises')) as { body: Exercise[] }
  const ids = Object.fromEntries(exercises.map((exercise) => [exercise.libraryId, exercise.id]))
  for (const [exercise, weekdays] of Object.entries(planned))
    for (const weekday of weekdays)
      await api.post('/api/plan').send({ weekday, exerciseId: ids[exercise], sets: '3', reps: '8–12 s', notes: '', optional: false })
  const skills = answerSkills(today, { ...trained, ids }, { followed: [id], onStep: () => moved(), ...onStep })
  render(<SkillsPage skill={id} />)
  await screen.findByRole('button', { name: 'Unfollow' })
  return { api, ids, ...skills }
}

/** What an element says, its no-break spaces as plain ones. */
const plainText = (element: HTMLElement) => element.textContent.replaceAll('\u00a0', ' ')

const reachedTuck: Trained = {
  logged: {
    'tuck-front-lever': [
      [8, [15, 15, 15]],
      [4, [16, 15, 15]],
    ],
  },
  planned: { 'tuck-front-lever': [1, 4] },
}
const reachedAdvanced: Trained = {
  logged: {
    'advanced-tuck-front-lever': [
      [8, [12, 12, 12]],
      [4, [13, 12, 12]],
    ],
  },
  planned: { 'advanced-tuck-front-lever': [1, 4] },
}

test('the next step: its target and the days it goes on, then that it is planned; the focus goes to the step one is on', async () => {
  const { steps, trained } = await openSkill('front-lever', reachedTuck)
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  const sheet = await screen.findByRole('dialog', { name: 'Advanced tuck front lever' })
  expect(sheet).toHaveTextContent('Next step')
  expect(await within(sheet).findByText('In your plan, in place of Tuck front lever')).toBeInTheDocument()
  expect(sheet).toHaveTextContent('Target3 × 12 s')
  expect(within(sheet).getAllByRole('listitem').map(plainText)).toEqual(['Monday3 × 8–12 s', 'Thursday3 × 8–12 s'])
  expect(sheet).toHaveTextContent('From today.')

  trained.planned = { 'advanced-tuck-front-lever': [1, 4] }
  await userEvent.click(within(sheet).getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByText('Advanced tuck front lever is in your plan from today.')).toBeInTheDocument()
  expect(steps).toEqual([{ to: 'advanced-tuck-front-lever', from: 'tuck-front-lever' }])
  const done = screen.getByRole('button', { name: 'Done' })
  await waitFor(() => expect(done).toHaveFocus())
  await userEvent.click(done)
  await waitFor(() => expect(screen.getByRole('button', { name: 'About Advanced tuck front lever' })).toHaveFocus())
})

test('two to choose from: none is picked for you, the plan shows once one is', async () => {
  const { steps } = await openSkill('front-lever', reachedAdvanced)
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  const sheet = await screen.findByRole('dialog', { name: 'Which one next?' })
  const straddle = await within(sheet).findByRole('radio', { name: /^Straddle front lever/ })
  expect(
    within(sheet)
      .getAllByRole('radio')
      .filter((radio) => (radio as HTMLInputElement).checked),
  ).toEqual([])
  expect(within(sheet).getByRole('button', { name: 'Put it in my plan' })).toBeDisabled()

  await userEvent.click(within(sheet).getByRole('radio', { name: /^One-leg front lever/ }))
  expect(await within(sheet).findAllByText('3 × 6–10 s per side')).toHaveLength(2)
  await userEvent.click(straddle)
  expect(within(sheet).getAllByText('3 × 6–10 s')).toHaveLength(2)
  await userEvent.click(within(sheet).getByRole('button', { name: 'Put it in my plan' }))
  await screen.findByText(/^Straddle front lever is in your plan/)
  expect(steps).toEqual([{ to: 'straddle-front-lever', from: 'advanced-tuck-front-lever' }])
})

test('after sets of the old step today the new one starts tomorrow', async () => {
  const startsOn = addDays(today, 1)
  await openSkill('front-lever', reachedTuck, { previewed: { startsOn }, onStep: () => moved({ startsOn }) })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  expect(await screen.findByText('From tomorrow, as you have done Tuck front lever today.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByText('Advanced tuck front lever is in your plan from tomorrow.')).toBeInTheDocument()
})

test('on a holiday it says from when before the tap, and that the holiday’s week stays after it', async () => {
  const holidayUntil = `${today.slice(0, 4)}-12-31`
  await openSkill('front-lever', reachedTuck, { previewed: { holidayUntil }, onStep: () => moved({ holidayUntil }) })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  expect(await screen.findByText(/^After your holiday, from \w+,? 1 January\.$/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByText('Your holiday keeps its own week until 31 Dec. After that, Advanced tuck front lever is in your plan.')).toBeInTheDocument()
})

test('the days of a later plan stand apart, with what a day has already', async () => {
  const day = (plan: string | null, weekday: number, more = {}) => ({ plan, weekday, sets: '3', reps: '8–12 s', isThere: false, ...more })
  const days = [day(null, 1), day('2099-01-05', 1, { sets: '2–3' }), day('2099-01-05', 4, { reps: '10 s', isThere: true })]
  await openSkill('front-lever', reachedTuck, { previewed: { days } })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  const now = await screen.findByRole('list', { name: 'In your plan, in place of Tuck front lever' })
  expect(now).toHaveTextContent(/^Monday3 × 8–12 s$/)
  const later = screen.getByRole('list', { name: 'And in your plan from 5 Jan 2099 on' })
  expect(within(later).getAllByRole('listitem').map(plainText)).toEqual(['Monday2–3 × 8–12 s', 'ThursdayAlready planned: 3 × 10 s'])
  expect(screen.getByText('From today.')).toBeInTheDocument()
})

test.for([
  ['2099-01-05', 'Only from 5 Jan 2099 on, when that plan starts.'],
  [addDays(today, 1), 'From tomorrow.'], // back again on the day of a move
])('only a later plan has the old step (from %s): it says so', async ([plan, text]) => {
  await openSkill('front-lever', reachedTuck, { previewed: { days: [{ plan, weekday: 1, sets: '3', reps: '8–12 s', isThere: false }] } })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(screen.queryByText('From today.')).not.toBeInTheDocument()
})

test('a first step goes on the weekdays picked, with what usually comes first and that one may start anyway', async () => {
  const { steps } = await openSkill('front-lever', {})
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  const sheet = await screen.findByRole('dialog', { name: 'Tuck front lever' })
  expect(await within(sheet).findByText(/^Usually comes first.*Pull-up 1 × 8.*You can start anyway/)).toBeInTheDocument()
  const put = within(sheet).getByRole('button', { name: 'Put it in my plan' })
  await userEvent.click(await within(sheet).findByRole('checkbox', { name: 'Thursday' }))
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Monday' }))
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Sunday' }))
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Sunday' }))
  expect(sheet).toHaveTextContent('3 × 9–15 s each time')
  expect(sheet).toHaveTextContent('2 or 3 times a week at most')
  await userEvent.click(put)
  await screen.findByText(/^Tuck front lever is in your plan/)
  expect(steps).toEqual([{ to: 'tuck-front-lever', weekdays: [1, 4] }])
})

test('any step still open can be put in the plan from the way; one step back is there too', async () => {
  const { steps } = await openSkill('front-lever', reachedAdvanced)
  await userEvent.click(screen.getByRole('button', { name: /^Tuck front lever/ }))
  expect(await screen.findByRole('dialog', { name: 'Tuck front lever' })).toHaveTextContent('A step back')
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  // Two steps on, it is just called by its place.
  await userEvent.click(screen.getByRole('button', { name: /^Front lever/ }))
  expect(await screen.findByRole('dialog', { name: 'Front lever' })).toHaveTextContent('Step 4 of 4')
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))

  await userEvent.click(screen.getByRole('button', { name: 'Back a step' }))
  const sheet = await screen.findByRole('dialog', { name: 'Tuck front lever' })
  await within(sheet).findByText('In your plan, in place of Advanced tuck front lever')
  await userEvent.click(within(sheet).getByRole('button', { name: 'Put it in my plan' }))
  await screen.findByText(/^Tuck front lever is in your plan/)
  expect(steps).toEqual([{ to: 'tuck-front-lever', from: 'advanced-tuck-front-lever' }])
})

test('refused, the sheet says why and stays; closed without a change, the focus goes back to the button', async () => {
  await openSkill('front-lever', reachedTuck, { onStep: () => new Error('Tuck front lever isn’t in your plan.') as never })
  const next = screen.getByRole('button', { name: 'Next step' })
  await userEvent.click(next)
  await screen.findByText(/^In your plan, in place of/)
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tuck front lever isn’t in your plan.')
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(next).toHaveFocus())
})

test('refused for one of two: nothing is said of it with the other one picked', async () => {
  await openSkill('front-lever', reachedAdvanced, { onStep: () => new Error('Not now.') })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  await userEvent.click(await screen.findByRole('radio', { name: /^One-leg front lever/ }))
  await screen.findByText(/^In your plan, in place of/)
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Not now.')
  await userEvent.click(screen.getByRole('radio', { name: /^Straddle front lever/ }))
  await screen.findByText(/^In your plan, in place of/)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByText(/^Your plan has changed/)).not.toBeInTheDocument()
})

test('moved on another device meanwhile: it says so and shows the plan as it is now, and so does the page behind', async () => {
  const { trained, steps } = await openSkill('front-lever', reachedTuck, {
    onStep: () => {
      trained.planned = { 'advanced-tuck-front-lever': [1, 4] }
      return new Error('Neither is in your plan.')
    },
  })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  await screen.findByText(/^In your plan, in place of/)
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  const sheet = screen.getByRole('dialog')
  expect(await within(sheet).findByRole('status')).toHaveTextContent('Your plan has changed meanwhile. This is how it looks now.')
  expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument()
  // It is on Mondays and Thursdays already: there are other days to pick, and nothing to do without one.
  expect(sheet).toHaveTextContent('In your plan: Mon, Thu')
  expect(within(sheet).getByRole('checkbox', { name: 'Monday' })).toBeDisabled()
  expect(within(sheet).getByRole('button', { name: 'Put it in my plan' })).toBeDisabled()
  await userEvent.click(within(sheet).getByRole('checkbox', { name: 'Saturday' }))
  await userEvent.click(within(sheet).getByRole('button', { name: 'Put it in my plan' }))
  await waitFor(() => expect(steps.at(-1)).toEqual({ to: 'advanced-tuck-front-lever', weekdays: [6] }))
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(await screen.findByRole('button', { name: 'About Advanced tuck front lever' })).toBeInTheDocument()
})

test('moved to a third step meanwhile: the new one takes the place of that', async () => {
  let isMoved = false
  const { trained, steps } = await openSkill('front-lever', reachedAdvanced, {
    onStep: () => {
      if (isMoved) return moved()
      isMoved = true
      trained.planned = { 'straddle-front-lever': [2] }
      return new Error('Neither is in your plan.')
    },
  })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  await userEvent.click(await screen.findByRole('radio', { name: /^One-leg front lever/ }))
  await screen.findByText(/^In your plan, in place of/)
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByText('In your plan, in place of Straddle front lever')).toBeInTheDocument()
  expect(screen.getByText(/^Your plan has changed meanwhile/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  await screen.findByText(/^One-leg front lever is in your plan/)
  expect(steps.at(-1)).toEqual({ to: 'one-leg-front-lever', from: 'straddle-front-lever' })
})

test('offline nothing can be moved, and it says so', async () => {
  await openSkill('front-lever', reachedTuck)
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  await screen.findByText(/^In your plan, in place of/)
  await waitFor(() => {
    act(() => setStatus({ online: false })) // (a read still on its way says online again)
    expect(screen.getByRole('button', { name: 'Put it in my plan' })).toBeDisabled()
    expect(within(screen.getByRole('dialog')).getByText("You're offline. This needs a connection.")).toBeInTheDocument()
  })
})

test('the connection gone with the tap: said once, not as an error, and gone again with it back', async () => {
  const { steps } = await openSkill('front-lever', reachedTuck)
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  await screen.findByText(/^In your plan, in place of/)
  const answering = globalThis.fetch
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  const sheet = within(screen.getByRole('dialog'))
  await waitFor(() => expect(sheet.getAllByText("You're offline. This needs a connection.")).toHaveLength(1))
  expect(sheet.queryByRole('alert')).not.toBeInTheDocument()

  vi.stubGlobal('fetch', answering)
  act(() => notifySynced())
  await waitFor(() => expect(sheet.queryByText(/You're offline/)).not.toBeInTheDocument())
  await userEvent.click(sheet.getByRole('button', { name: 'Put it in my plan' }))
  await waitFor(() => expect(steps).toHaveLength(1))
})

test('opened without a connection, never read before: what the step asks for, and that the rest needs one', async () => {
  startTestApi()
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  const move = { skill: 'front-lever', to: ['advanced-tuck-front-lever'], from: 'tuck-front-lever' }
  render(<StepSheet move={move} today={today} onMoved={() => {}} onRefused={() => {}} onClose={() => {}} focusAfter={() => {}} />)
  const sheet = await screen.findByRole('dialog', { name: 'Advanced tuck front lever' })
  await waitFor(() => expect(within(sheet).getAllByText("You're offline. This needs a connection.")).toHaveLength(1))
  expect(sheet).toHaveTextContent('Target3 × 12 s')
  expect(within(sheet).getByRole('button', { name: 'Put it in my plan' })).toBeDisabled()
})

test('further ahead: which steps that skips, what is open on the way there and the caution; it stays allowed', async () => {
  const { steps } = await openSkill('front-lever', reachedTuck)
  // The next one skips nothing.
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  const next = within(await screen.findByRole('dialog', { name: 'Advanced tuck front lever' }))
  await next.findByText(/^In your plan, in place of/)
  expect(next.queryByText(/^This skips/)).not.toBeInTheDocument()
  expect(next.queryByText(/2 or 3 times a week at most/)).not.toBeInTheDocument()
  await userEvent.click(next.getByRole('button', { name: 'Close' }))

  await userEvent.click(screen.getByRole('button', { name: /^Front lever/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Front lever' })
  expect(await within(sheet).findByText('This skips Advanced tuck front lever, One-leg front lever or Straddle front lever.')).toBeInTheDocument()
  expect(await within(sheet).findByText(/2 or 3 times a week at most/)).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Put it in my plan' }))
  await waitFor(() => expect(steps).toEqual([{ to: 'front-lever', from: 'tuck-front-lever' }]))
})

test('nothing begun and straight to the goal: the needs of the steps on the way too', async () => {
  await openSkill('handstand-push-up', { planned: { 'pike-push-up': [1] } })
  await userEvent.click(screen.getByRole('button', { name: /^Handstand push-up/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Handstand push-up' })
  expect(await within(sheet).findByText(/^Usually comes first.*: Chest-to-wall handstand 3 × 30 s\./)).toBeInTheDocument()
  expect(sheet).toHaveTextContent('This skips Elevated pike push-up, Negative handstand push-up.')
  // A skill without straight arms has no such caution.
  expect(within(sheet).queryByText(/2 or 3 times a week at most/)).not.toBeInTheDocument()
})

test('steps go into the plan only once the skill is followed; until then a tap says how one is done', async () => {
  startTestApi()
  answerSkills(today)
  render(<SkillsPage skill="handstand-push-up" />)
  const step = await screen.findByRole('button', { name: /^Elevated pike push-up/ })
  await userEvent.click(step)
  expect(await screen.findByRole('dialog', { name: 'Elevated pike push-up' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Put it in my plan' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))

  await userEvent.click(screen.getByRole('button', { name: 'Follow' }))
  await screen.findByRole('button', { name: 'Unfollow' })
  await userEvent.click(step)
  const sheet = await screen.findByRole('dialog', { name: 'Elevated pike push-up' })
  expect(within(sheet).getByRole('button', { name: 'Put it in my plan' })).toBeInTheDocument()
})

test('in German', async () => {
  await openSkill('front-lever', reachedAdvanced)
  act(() => setLanguage('de-DE'))
  await userEvent.click(await screen.findByRole('button', { name: 'Nächster Schritt' }))
  await userEvent.click(await screen.findByRole('radio', { name: /^Straddle Front Lever/ }))
  expect(await screen.findByText('Ersetzt in deinem Plan: Advanced Tuck Front Lever')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'In meinen Plan übernehmen' }))
  expect(await screen.findByText('Ab heute in deinem Plan: Straddle Front Lever.')).toBeInTheDocument()
})
