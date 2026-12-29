// More → Skills: the list, following a skill, and the way through one with the state of each step.
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { skills } from '../../../shared/training/skills/skills.ts'
import { App } from '../../app/App.tsx'
import { localToday } from '../../common/dates.ts'
import { getT, loadLanguage, setLanguage } from '../../i18n/index.ts'
import { setStatus } from '../../offline/status.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { answerSkills, type Trained } from '../../testing/test-skills.ts'
import { skillName, targetText } from './skill-text.ts'
import { SkillsPage } from './SkillsPage.tsx'

afterEach(() => setStatus({ online: true, stale: false }))

const on = '2026-12-28'
/** On the advanced tuck, the tuck reached, one of the needs open. */
const middle: Trained = {
  logged: {
    'pull-up': [[20, [9, 8]]],
    'inverted-row': [[18, [10, 9, 8]]],
    'tuck-front-lever': [
      [27, [15, 15, 15]],
      [23, [16, 15, 15]],
    ],
    'advanced-tuck-front-lever': [
      [9, [9, 9, 8]],
      [6, [11, 12, 9, 5]],
    ],
  },
  planned: { 'advanced-tuck-front-lever': [1, 4] },
}

test('every skill has a name and says what it is, in both languages', async () => {
  for (const language of ['en-GB', 'de-DE'] as const) {
    await loadLanguage(language === 'de-DE' ? 'de' : 'en')
    setLanguage(language)
    for (const { id } of skills) expect(getT().skills.about[id], `${id}, ${language}`).toBeTruthy()
  }
  expect(['front-lever', 'handstand-push-up', 'wall-handstand'].map(skillName)).toEqual(['Front Lever', 'Handstand-Liegestütz', 'Handstand an der Wand'])
})

test('a target is written as its exercise counts it, never torn apart at the end of a line', () => {
  expect(targetText({ sets: 3, amount: 15 }, 'tuck-front-lever')).toBe('3\u00a0×\u00a015\u00a0s')
  expect(targetText({ sets: 3, amount: 10 }, 'one-leg-front-lever')).toBe('3\u00a0×\u00a010\u00a0s per side')
  expect(targetText({ sets: 3, amount: 3, lowering: 5 }, 'negative-handstand-push-up')).toBe('3\u00a0×\u00a03, 5\u00a0s down each')
  expect(getT().skills.stepOf(2, 4)).toBe('Step\u00a02\u00a0of\u00a04')
})

test('from More to the list and on to a skill, and back the same way', async () => {
  await startTestApi().put('/api/setup').send({ done: true })
  answerSkills(localToday(), {}, { followed: ['wall-handstand'] })
  window.history.replaceState(null, '', '/more')
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: /^Skills/ }))

  const followed = await screen.findByRole('region', { name: 'You follow' })
  expect(within(followed).getByRole('button')).toHaveTextContent('Wall handstandStep 1 of 2 · Wall walk')
  const others = screen.getByRole('region', { name: 'More skills' })
  expect(
    within(others)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(
    expect.arrayContaining([
      'Front leverHold your whole body level under the bar, arms straight.4 steps',
      'Handstand push-upIn a handstand against the wall, lower your head to the floor and press back up.4 steps',
    ]),
  )

  await userEvent.click(within(others).getByRole('button', { name: /^Front lever/ }))
  expect(await screen.findByRole('heading', { name: 'Front lever' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/more/skills/front-lever')
  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await waitFor(() => expect(window.location.pathname).toBe('/more/skills'))
})

test('with nothing followed the list says what a skill is; a goal reached shows as that', async () => {
  startTestApi()
  const { following } = answerSkills(on, { logged: { 'chest-to-wall-handstand': [[3, [30, 31, 30]]] } })
  const page = render(<SkillsPage />)
  expect(await screen.findByText(/^A skill is a goal with the steps/)).toBeInTheDocument()
  page.unmount()

  following.add('wall-handstand')
  render(<SkillsPage />)
  expect(within(await screen.findByRole('region', { name: 'You follow' })).getByRole('button')).toHaveTextContent(/^Wall handstand\s*Goal reached$/)
  expect(screen.queryByText(/^A skill is a goal/)).not.toBeInTheDocument()
})

test('following a skill held with straight arms shows the caution first; the focus stays with the button', async () => {
  startTestApi()
  const { following } = answerSkills(on)
  render(<SkillsPage skill="front-lever" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Follow' }))
  const caution = await screen.findByRole('alertdialog', { name: 'Go easy on your elbows and shoulders' })
  expect(caution).toHaveTextContent('2 or 3 times a week at most')
  await userEvent.click(within(caution).getByRole('button', { name: 'Cancel' }))
  expect(following.size).toBe(0)

  await userEvent.click(screen.getByRole('button', { name: 'Follow' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Follow' }))
  const unfollow = await screen.findByRole('button', { name: 'Unfollow' })
  await waitFor(() => expect(unfollow).toHaveFocus())
  expect([...following]).toEqual(['front-lever'])

  await userEvent.click(unfollow)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Follow' })).toHaveFocus())
  expect(following.size).toBe(0)
})

test('one without straight arms is followed at once', async () => {
  startTestApi()
  answerSkills(on)
  render(<SkillsPage skill="handstand-push-up" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Follow' }))
  expect(await screen.findByRole('button', { name: 'Unfollow' })).toBeInTheDocument()
  expect(screen.queryByText(/^With straight arms/)).not.toBeInTheDocument()
})

test('the way: what comes first, each step with its state in words, the current one with its target, best session and days', async () => {
  startTestApi()
  answerSkills(on, middle, { followed: ['front-lever'] })
  render(<SkillsPage skill="front-lever" />)
  expect(await screen.findByText('Step 2 of 4')).toBeInTheDocument()
  const button = (name: RegExp) => screen.getByRole('button', { name })
  expect(button(/^About Pull-up: 1\s×\s8, Done$/)).toBeInTheDocument()
  expect(button(/^About Hollow hold: 3\s×\s30\ss, Open$/)).toBeInTheDocument()
  expect(button(/^Tuck front lever/)).toHaveTextContent('3 × 15 sReached')
  expect(button(/^One-leg front lever/)).toHaveTextContent('3 × 10 s per sideOpen')

  const current = document.querySelector<HTMLElement>('[aria-current="step"]')!
  expect(current).toHaveTextContent('You are hereAdvanced tuck front lever')
  expect(current).toHaveTextContent('Target3 × 12 sin two sessions in a row')
  expect(current).toHaveTextContent('Best session, Tue 22 Dec')
  // (four sets done, the target asks for three: the best ones, as they were done)
  expect(
    within(current)
      .getAllByRole('listitem')
      .map((set) => set.getAttribute('aria-label')!.replaceAll('\u00a0', ' ')),
  ).toEqual(['11 of 12 s', '12 of 12 s', '9 of 12 s'])
  expect(current).toHaveTextContent('In your plan: Mon, Thu')
  // The two to choose from are together, with that one is enough.
  const level = button(/^Straddle front lever/).closest('li')!
  expect(level).toHaveTextContent('One of these is enough')
  expect(within(level).getByRole('button', { name: /^One-leg front lever/ })).toBeInTheDocument()
  expect(screen.getByText(/usual values from coaching, not measurements/)).toBeInTheDocument()
})

test('at the start it says where to start; at the goal, that it is reached', async () => {
  startTestApi()
  const { trained } = answerSkills(on)
  const page = render(<SkillsPage skill="front-lever" />)
  expect(await screen.findByText('Start here')).toBeInTheDocument()
  expect(screen.getByText('No session yet.')).toBeInTheDocument()
  expect(screen.getByText('Not in your plan yet')).toBeInTheDocument()
  page.unmount()

  trained.logged = { 'front-lever': [[2, [6]]] }
  render(<SkillsPage skill="front-lever" />)
  await waitFor(() => expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Goal reachedFront lever'))
  expect(screen.getByRole('button', { name: /^Tuck front lever/ })).toHaveTextContent('Behind you')
  expect(screen.queryByText('Step 4 of 4')).not.toBeInTheDocument()
})

test('an exercise that logs only its sets: the page says that it can’t tell, and why', async () => {
  startTestApi()
  answerSkills(on, { planned: { 'pike-push-up': [2] }, untracked: ['pike-push-up'] }, { followed: ['handstand-push-up'] })
  render(<SkillsPage skill="handstand-push-up" />)
  expect(await screen.findByText(/^Your “Pike push-up” doesn’t log reps per set.*you decide/)).toBeInTheDocument()
  expect(screen.queryByText('No session yet.')).not.toBeInTheDocument()
  // A step's own need stands with it.
  expect(screen.getByText('First, usually: Chest-to-wall handstand 3 × 30 s (open)')).toBeInTheDocument()
})

test('the connection gone as one follows: said once, not as an error', async () => {
  startTestApi()
  answerSkills(on)
  render(<SkillsPage skill="handstand-push-up" />)
  await screen.findByRole('button', { name: 'Follow' })
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(screen.getByRole('button', { name: 'Follow' }))
  await waitFor(() => expect(screen.getAllByText("You're offline. This needs a connection.")).toHaveLength(1))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('offline: what was seen last stays, following is off and says why; never loaded, the page says that', async () => {
  startTestApi()
  answerSkills(on, middle)
  const page = render(<SkillsPage skill="front-lever" />)
  const follow = await screen.findByRole('button', { name: 'Follow' })
  await waitFor(() => {
    act(() => setStatus({ online: false })) // (a read still on its way says online again)
    expect(follow).toBeDisabled()
    expect(screen.getByText("You're offline. This needs a connection.")).toBeInTheDocument()
  })
  page.unmount()

  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  render(<SkillsPage skill="wall-handstand" />)
  expect(await screen.findByText("This page hasn't been loaded on this phone yet")).toBeInTheDocument()
})

test('in German', async () => {
  startTestApi()
  answerSkills(on, middle, { followed: ['front-lever'] })
  setLanguage('de-DE')
  render(<SkillsPage skill="front-lever" />)
  expect(await screen.findByText('Schritt 2 von 4')).toBeInTheDocument()
  expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Hier bist duAdvanced Tuck Front Lever')
  expect(screen.getByText('In deinem Plan: Mo, Do')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Tuck Front Lever/ })).toHaveTextContent('Erreicht')
  expect(screen.getByRole('button', { name: 'Nicht mehr folgen' })).toBeInTheDocument()
})

test('the way so far: each session a point on one line up to the goal, and the same as a table, newest first', async () => {
  startTestApi()
  answerSkills(on, middle, { followed: ['front-lever'] })
  render(<SkillsPage skill="front-lever" />)
  const chart = await screen.findByRole('img', { name: 'Step by step up to the goal' })
  expect(chart.querySelectorAll('circle')).toHaveLength(4)
  // A row per step, the goal on top.
  expect([...chart.querySelectorAll('text')].slice(0, 4).map((text) => text.textContent)).toEqual(['1', '2', '3', 'Goal'])

  await userEvent.click(screen.getByText('Sessions as a table'))
  const rows = within(screen.getByRole('table', { name: 'Sessions on the way to the goal' })).getAllByRole('row')
  expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([
    ['Date', 'Step', 'Best set', 'Target'],
    ['22 Dec', 'Advanced tuck front lever', '12\u00a0s', '89 %'],
    ['19 Dec', 'Advanced tuck front lever', '9\u00a0s', '72 %'],
    ['5 Dec', 'Tuck front lever', '16\u00a0s', '100 %'],
    ['1 Dec', 'Tuck front lever', '15\u00a0s', '100 %'],
  ])
})

test('without a session the line says what will be there, once the skill is followed and its step can be judged', async () => {
  startTestApi()
  const { following, trained } = answerSkills(on)
  const page = render(<SkillsPage skill="front-lever" />)
  await screen.findByText('Start here')
  expect(screen.queryByRole('heading', { name: 'Your way so far' })).not.toBeInTheDocument()
  page.unmount()
  following.add('front-lever')
  render(<SkillsPage skill="front-lever" />)
  expect(await screen.findByText(/^Every session of a step becomes a point here/)).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: /^Step by step/ })).not.toBeInTheDocument()

  cleanup()
  Object.assign(trained, { planned: { 'tuck-front-lever': [2] }, untracked: ['tuck-front-lever'] })
  render(<SkillsPage skill="front-lever" />)
  expect(await screen.findByText(/you decide/)).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Your way so far' })).not.toBeInTheDocument()
})
