// The hint on Training for a step of a skill (progression.ts), and the step sheet it opens.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import type { DaySkill } from '../../../shared/training/skills/standing.ts'
import { addDays, localToday } from '../../common/dates.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { answerSkills } from '../../testing/test-skills.ts'
import type { Day, Exercise } from '../types.ts'
import { TrainingPage } from '../TrainingPage.tsx'

const today = localToday()
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() || 7
const ready: DaySkill = { id: 'front-lever', standing: 'ready', to: ['advanced-tuck-front-lever'], upTo: 15, goalReached: false, next: [] }

/** Training with the tuck planned today and tomorrow, last done two days ago, as the server answers it: with `skill`. */
async function openTraining(skill: DaySkill | undefined, date = today) {
  const api = startTestApi()
  await api.post('/api/setup/starter').send({ exercises: ['tuck-front-lever', 'advanced-tuck-front-lever'] })
  const { body: exercises } = (await api.get('/api/exercises')) as { body: Exercise[] }
  const [tuck, advanced] = ['tuck-front-lever', 'advanced-tuck-front-lever'].map((id) => exercises.find(({ libraryId }) => libraryId === id)!)
  const entry = { exerciseId: tuck.id, sets: '3', reps: '9–15 s', notes: '', optional: false }
  const planned: number[] = []
  for (const day of [today, addDays(today, 1)]) planned.push((await api.post('/api/plan').send({ ...entry, weekday: weekdayOf(day) })).body.id)
  await api.put(`/api/days/${addDays(today, -2)}/exercises/${tuck.id}`).send({ setsDone: 3 })
  for (const setNumber of [1, 2, 3])
    await api
      .put(`/api/days/${addDays(today, -2)}/exercises/${tuck.id}/sets/${setNumber}`)
      .send({ reps: 15, weightKg: null, easierReps: null, timedReps: null })
  const { steps } = answerSkills(
    today,
    { planned: { 'tuck-front-lever': [1] } },
    {
      followed: ['front-lever'],
      onStep: () => ({ exerciseId: advanced.id, planId: 1, startsOn: today, holidayUntil: null }),
    },
  )
  const through = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const answer = await through(url, init)
    if (!/^\/api\/days\/[\d-]+$/.test(url) || (init?.method ?? 'GET') !== 'GET') return answer
    const day = (await answer.json()) as Day
    const entries = day.entries.map((one) => (one.exerciseId === tuck.id && skill ? { ...one, skill } : one))
    return new Response(JSON.stringify({ ...day, entries }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  render(<TrainingPage today={today} date={date} />)
  await screen.findByRole('listitem', { name: 'Tuck front lever' })
  await screen.findByLabelText('Next step') // (the hint comes with the exercises, a read of its own)
  /** What the server does to the plan. */
  const move = () => api.put(`/api/plan/${planned[0]}`).send({ ...entry, exerciseId: advanced.id, reps: '8–12 s', weekday: weekdayOf(today) })
  return { steps, move }
}

test('ready for the next step: the hint opens the sheet, then the new step is on top with the focus on its Log button', async () => {
  const { steps, move } = await openTraining(ready)
  expect(screen.getByLabelText('Next step')).toHaveTextContent('Ready for the next step: Advanced tuck front lever.')
  await userEvent.click(within(screen.getByLabelText('Next step')).getByRole('button', { name: 'Next step' }))
  const sheet = await screen.findByRole('dialog', { name: 'Advanced tuck front lever' })
  await within(sheet).findByText('In your plan, in place of Tuck front lever')
  await move()
  await userEvent.click(within(sheet).getByRole('button', { name: 'Put it in my plan' }))
  await screen.findByText('Advanced tuck front lever is in your plan from today.')
  expect(steps).toEqual([{ to: 'advanced-tuck-front-lever', from: 'tuck-front-lever' }])

  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  const card = await screen.findByRole('listitem', { name: 'Advanced tuck front lever' })
  await waitFor(() => expect(within(card).getByRole('button', { name: /^Log set 1/ })).toHaveFocus())
})

test('on another day than today the hint has no button', async () => {
  await openTraining(ready, addDays(today, 1))
  const hint = screen.getByLabelText('Next step')
  expect(hint).toHaveTextContent('Ready for the next step')
  expect(within(hint).queryByRole('button', { name: 'Next step' })).not.toBeInTheDocument()
})

test('at the target with no step due: to stay with it, no harder variation', async () => {
  await openTraining({ ...ready, standing: null, to: [] })
  expect(screen.getByLabelText('Next step')).toHaveTextContent('This step’s target is 3 × 15 s: stay with it.')
})

test('better a step back: its button says so; a day saved on the phone before skills has the hint as before', async () => {
  await openTraining({ ...ready, standing: 'back' })
  expect(screen.getByLabelText('Next step')).toHaveTextContent('Maybe a step back')
  expect(screen.getByRole('button', { name: 'Back a step' })).toBeInTheDocument()
  cleanup()

  await openTraining(undefined)
  expect(screen.getByLabelText('Next step')).toHaveTextContent('Every set reached 9–15 s last time: add weight or a harder variation')
})
