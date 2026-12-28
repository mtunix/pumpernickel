// The step sheet from a skill's page: the next step or one of two, the days and reps that go into the plan, a first step
// with its weekdays, a step back, and what it says afterwards.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { addDays, localToday } from '../../common/dates.ts'
import { setLanguage } from '../../i18n/index.ts'
import { setStatus } from '../../offline/status.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { answerSkills, type Trained } from '../../testing/test-skills.ts'
import type { Exercise } from '../types.ts'
import { SkillsPage } from './SkillsPage.tsx'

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
  expect(
    within(sheet)
      .getAllByRole('listitem')
      .map((day) => day.textContent),
  ).toEqual(['Monday3 × 8–12 s', 'Thursday3 × 8–12 s'])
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
  const { api, ids } = await openSkill('front-lever', reachedTuck, { onStep: () => moved({ startsOn: addDays(today, 1) }) })
  await api.put(`/api/days/${today}/exercises/${ids['tuck-front-lever']}`).send({ setsDone: 1 })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  expect(await screen.findByText('From tomorrow, as you have done Tuck front lever today.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByText('Advanced tuck front lever is in your plan from tomorrow.')).toBeInTheDocument()
})

test('on a holiday it says that the holiday’s week stays, and until when', async () => {
  await openSkill('front-lever', reachedTuck, { onStep: () => moved({ holidayUntil: `${today.slice(0, 4)}-12-31` }) })
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }))
  await screen.findByText(/^In your plan, in place of/)
  await userEvent.click(screen.getByRole('button', { name: 'Put it in my plan' }))
  expect(await screen.findByText('Your holiday keeps its own week until 31 Dec. After that, Advanced tuck front lever is in your plan.')).toBeInTheDocument()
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
  expect(await screen.findByText('In deinem Plan statt Advanced Tuck Front Lever')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'In meinen Plan übernehmen' }))
  expect(await screen.findByText('Ab heute in deinem Plan: Straddle Front Lever.')).toBeInTheDocument()
})
