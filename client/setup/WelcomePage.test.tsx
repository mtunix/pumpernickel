import { useState } from 'react'
// The first-run setup, step by step: what each step saves, which steps follow from "What is it for?", skipping.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { resetAccount, signIn, startAccount } from '../accounts/account.ts'
import { startAccountsTestApi, startTestApi } from '../testing/test-api.ts'
import { holdRequests, settleRequests } from '../testing/test-requests.ts'
import { setWaistEvery } from '../body/waist-setting.ts'
import { setUnits } from '../common/units.ts'
import { type You, YouStep } from './steps/YouStep.tsx'
import { stepsFor, WelcomePage } from './WelcomePage.tsx'

const step = (title: string) => screen.findByRole('region', { name: title })
const click = async (scope: HTMLElement, name: string | RegExp) => userEvent.click(within(scope).getByRole('button', { name }))

/** The step without the wizard, which holds its answers. */
function YouStepAlone() {
  const [answers, setAnswers] = useState<Partial<You>>({})
  return <YouStep today="2026-12-16" answers={answers} onAnswers={setAnswers} onNext={() => {}} onBack={() => {}} />
}

test('the steps follow what the app is used for', () => {
  expect(stepsFor({ training: true, nutrition: true })).toEqual(['welcome', 'uses', 'you', 'training', 'food', 'done'])
  expect(stepsFor({ training: true, nutrition: false })).toEqual(['welcome', 'uses', 'training', 'done'])
  expect(stepsFor({ training: false, nutrition: true })).toEqual(['welcome', 'uses', 'you', 'food', 'done'])
  // Without the instance's steps (a member, or once an admin has finished the setup): no food data step.
  expect(stepsFor({ training: true, nutrition: true }, false)).toEqual(['welcome', 'uses', 'you', 'training', 'done'])
})

test('both: profile and first weigh-in with the target, a starter plan, the food data, then the first set', async () => {
  const api = startTestApi()
  window.history.replaceState(null, '', '/welcome')
  render(<WelcomePage today="2026-12-16" />)

  await click(await step('Welcome'), /Get started/)
  const uses = await step('What is it for?')
  expect(within(uses).getByRole('checkbox', { name: /^Training/ })).toBeChecked()
  expect(within(uses).getByRole('checkbox', { name: /^Nutrition/ })).toBeChecked()
  await click(uses, /Next/)

  const you = await step('About you')
  const save = within(you).getByRole('button', { name: /Save/ })
  expect(save).toBeDisabled()
  await userEvent.click(within(you).getByRole('radio', { name: 'Female' }))
  await userEvent.type(within(you).getByLabelText('Birth date'), '1994-03-08')
  await userEvent.type(within(you).getByRole('textbox', { name: 'Height (cm)' }), '168')
  await userEvent.type(within(you).getByRole('textbox', { name: 'Weight today (kg)' }), '64,5')
  await userEvent.click(within(you).getByRole('radio', { name: /On your feet a fair bit/ }))
  expect(save).toBeDisabled() // the goal is a choice too
  await userEvent.click(within(you).getByRole('radio', { name: 'Lose' }))
  expect(within(you).getByRole('radio', { name: 'Steady, 0.5 %' })).toBeChecked()
  const waist = within(you).getByRole('checkbox', { name: /^Measure my waist too/ })
  expect(waist).toBeChecked()
  await userEvent.click(waist)
  expect(waist).not.toBeChecked()
  await userEvent.click(save)

  const target = await step('Your target')
  expect(target).toHaveTextContent(/\d,\d{3} kcal/)
  expect(target).toHaveTextContent('More → Profile & targets')
  expect((await api.get('/api/profile')).body).toMatchObject({ validFrom: '2026-12-16', sex: 'female', heightCm: 168, pal: 1.6, goal: 'cut', ratePct: 0.5 })
  expect((await api.get('/api/weights?from=2026-12-16&to=2026-12-16')).body.weighIns).toEqual([{ date: '2026-12-16', kg: 64.5 }])
  expect((await api.get('/api/settings')).body.waistEvery).toBeNull()
  await click(target, /Next/)

  const training = await step('Your training')
  await userEvent.click(within(training).getByRole('radio', { name: /^Bodyweight at home/ }))
  expect(within(training).getByRole('switch', { name: /Also add 46 common exercises/ })).not.toBeChecked()
  await click(training, 'Next: your days')
  await click(training, 'Use this plan')
  const plan = await step('Your plan')
  expect(plan).toHaveTextContent('Bodyweight at home: 14 exercises and 16 plan entries added, with 12 muscle groups.')
  expect((await api.get('/api/exercises')).body).toHaveLength(14)
  await click(plan, /Next/)

  const food = await step('Food data')
  expect(food).toHaveTextContent('No food data yet')
  await click(food, /Next/)

  const done = await step('All set')
  await waitFor(async () => expect((await api.get('/api/setup')).body).toMatchObject({ needed: false, uses: { training: true, nutrition: true } }))
  expect(
    within(done)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim()),
  ).toEqual(['Log your first set', 'Log your first meal'])
  await click(done, 'Log your first set')
  await waitFor(() => expect(window.location.pathname).toBe('/training'))
})

test('Back goes a step back, with what was typed and picked still there; nothing is asked twice', async () => {
  const api = startTestApi()
  render(<WelcomePage today="2026-12-16" />)
  const welcome = await step('Welcome')
  expect(within(welcome).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  await click(welcome, /Get started/)
  await click(await step('What is it for?'), 'Back')
  await click(await step('Welcome'), /Get started/)
  await click(await step('What is it for?'), /Next/)

  const you = await step('About you')
  await userEvent.click(within(you).getByRole('radio', { name: 'Male' }))
  await userEvent.type(within(you).getByLabelText('Birth date'), '1990-01-01')
  await userEvent.type(within(you).getByRole('textbox', { name: 'Height (cm)' }), '180')
  await userEvent.type(within(you).getByRole('textbox', { name: 'Weight today (kg)' }), '82')
  await userEvent.click(within(you).getByRole('radio', { name: /Mostly sitting/ }))
  await click(you, 'Back')
  await click(await step('What is it for?'), /Next/)
  const again = await step('About you') // not saved yet, and still filled in
  expect(within(again).getByRole('textbox', { name: 'Weight today (kg)' })).toHaveValue('82')
  await userEvent.click(within(again).getByRole('radio', { name: 'Keep' }))
  await click(again, /Save/)
  await click(await step('Your target'), 'Back')
  expect(within(await step('About you')).getByRole('radio', { name: 'Keep' })).toBeChecked()
  await click(await step('About you'), /Save/)
  await click(await step('Your target'), /Next/)

  const training = await step('Your training')
  await userEvent.click(within(training).getByRole('radio', { name: /^Full body/ }))
  await click(training, 'Next: your days')
  await click(training, 'Back') // (only one: to the plans)
  await click(training, 'Next: your days')
  await click(training, 'Use this plan')
  await click(await step('Your plan'), /Next/)
  await click(await step('Food data'), 'Back')
  await click(await step('Your plan'), /Next/) // the plan is in already: not offered again
  await click(await step('Food data'), /Next/)
  expect(within(await step('All set')).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  expect((await api.get('/api/exercises')).body).toHaveLength(16)
})

test('Back to the units: another unit empties the height and weight typed in the one before', async () => {
  startTestApi()
  onTestFinished(() => setUnits('metric'))
  render(<WelcomePage today="2026-12-16" />)
  await click(await step('Welcome'), /Get started/)
  await click(await step('What is it for?'), /Next/)
  const you = await step('About you')
  await userEvent.click(within(you).getByRole('radio', { name: 'Male' }))
  await userEvent.type(within(you).getByRole('textbox', { name: 'Weight today (kg)' }), '82')
  await click(you, 'Back')
  const uses = await step('What is it for?')
  await userEvent.click(within(uses).getByRole('radio', { name: /^Imperial/ }))
  await click(uses, /Next/)
  expect(within(await step('About you')).getByRole('textbox', { name: 'Weight today (lb)' })).toHaveValue('')
  expect(within(await step('About you')).getByRole('radio', { name: 'Male' })).toBeChecked()
})

describe('the plan just added raises the target of a day it trains', () => {
  // 80 kg, 180 cm, 36 years: BMR 1,750 × 1.4 = 2,450 kcal, kept (server/energy/energy-api.test.ts).
  async function addFullBody(today: string) {
    vi.useFakeTimers({ toFake: ['Date'] }) // (the plan counts on the server's today only)
    onTestFinished(() => void vi.useRealTimers())
    vi.setSystemTime(new Date(`${today}T12:00:00`))
    const api = startTestApi()
    await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180, pal: 1.4, goal: 'maintain' })
    await api.put(`/api/weights/${today}`).send({ kg: 80 })
    render(<WelcomePage today={today} />)
    await click(await step('Welcome'), /Get started/)
    await click(await step('What is it for?'), /Next/)
    await click(await step('About you'), 'Skip this step')
    const training = await step('Your training')
    await userEvent.click(within(training).getByRole('radio', { name: /^Full body/ }))
    await click(training, 'Next: your days')
    await click(training, 'Use this plan')
    return step('Your plan')
  }

  test('a training day: both numbers', async () => {
    const plan = await addFullBody('2026-12-14') // a Monday
    expect(await within(plan).findByText(/^Today is a training day: your target is 2,\d{3} kcal today, 2,450 kcal without the training\.$/)).toBeInTheDocument()
  })

  test('another day: that it will', async () => {
    const plan = await addFullBody('2026-12-15')
    expect(await within(plan).findByText('On a training day your target is higher than 2,450 kcal: the training is added.')).toBeInTheDocument()
  })
})

test('nutrition only: no training step; every step can be skipped', async () => {
  const api = startTestApi()
  render(<WelcomePage today="2026-12-16" />)

  await click(await step('Welcome'), /Get started/)
  const uses = await step('What is it for?')
  await userEvent.click(within(uses).getByRole('checkbox', { name: /^Training/ }))
  await click(uses, /Next/)
  await click(await step('About you'), 'Skip this step')
  await click(await step('Food data'), /Next/)

  const done = await step('All set')
  expect(
    within(done)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim()),
  ).toEqual(['Log your first meal'])
  expect((await api.get('/api/profile')).body).toBeNull()
  await waitFor(async () => expect((await api.get('/api/setup')).body.uses).toEqual({ training: false, nutrition: true }))
})

test('uses and units chosen before and read only while their step shows are shown there, and stay', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ uses: { training: false, nutrition: true } })
  await api.put('/api/settings').send({ units: 'imperial' })
  const reading = holdRequests((request) => request === 'GET /api/setup')
  render(<WelcomePage today="2026-12-16" />)
  await click(await step('Welcome'), /Get started/)
  const uses = await step('What is it for?')
  await reading.release()
  act(() => setUnits('imperial')) // as the app's start does once the settings are read
  expect(within(uses).getByRole('checkbox', { name: /^Training/ })).not.toBeChecked()
  expect(within(uses).getByRole('radio', { name: /^Imperial/ })).toBeChecked()

  await click(uses, /Next/)
  await step('About you')
  await settleRequests()
  expect((await api.get('/api/setup')).body.uses).toEqual({ training: false, nutrition: true })
  expect((await api.get('/api/settings')).body.units).toBe('imperial')
})

test('"What is it for?" skipped before the choice of an earlier try is read: the steps stay and end with "done"', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ uses: { training: true, nutrition: false } })
  const reading = holdRequests((request) => request === 'GET /api/setup')
  render(<WelcomePage today="2026-12-16" />)
  await click(await step('Welcome'), /Get started/)
  await click(await step('What is it for?'), 'Skip this step')
  await step('About you')
  await reading.release()
  await click(await step('About you'), 'Skip this step')
  await step('Your training')
  await settleRequests()
  expect((await api.get('/api/setup')).body.uses).toEqual({ training: true, nutrition: false }) // (skipped: nothing saved)
})

describe('About you with a profile there already', () => {
  const profile = { validFrom: '2026-09-01', sex: 'male', birthDate: '1990-01-01', heightCm: 175, pal: 1.4 }

  test('what is not asked, and what is left as shown, keeps its value', async () => {
    const api = startTestApi()
    await api.put('/api/settings').send({ waistEvery: null })
    setWaistEvery(null) // (as the app's start does)
    await api.put('/api/profile').send({ ...profile, goal: 'cut', goalMode: 'kcal', fixedKcal: 300, proteinPerKg: 2.4, goalWeightKg: 70 })
    setUnits('imperial')
    render(<YouStepAlone />)
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Height (in)' })).toHaveValue('8.9')) // read back: 174.99 cm
    await userEvent.type(screen.getByRole('textbox', { name: 'Weight today (lb)' }), '180')
    await userEvent.click(screen.getByRole('radio', { name: /On your feet a fair bit/ }))
    await userEvent.click(screen.getByRole('button', { name: /Save/ }))
    await step('Your target')
    const kept = { heightCm: 175, goal: 'cut', goalMode: 'kcal', fixedKcal: 300, proteinPerKg: 2.4, goalWeightKg: 70 }
    expect((await api.get('/api/profile')).body).toMatchObject({ validFrom: '2026-12-16', pal: 1.6, ...kept })
    expect((await api.get('/api/settings')).body.waistEvery).toBeNull()
  })

  test('read after the first answers, it fills in only the others', async () => {
    const api = startTestApi()
    await api.put('/api/profile').send(profile)
    const reading = holdRequests((request) => request === 'GET /api/profile')
    render(<YouStepAlone />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Height (cm)' }), '181')
    await reading.release()
    expect(screen.getByRole('radio', { name: 'Male' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Height (cm)' })).toHaveValue('181')
  })
})

/** Through the first steps with training only, to the training step. */
async function toTraining() {
  await click(await step('Welcome'), /Get started/)
  const uses = await step('What is it for?')
  await userEvent.click(within(uses).getByRole('checkbox', { name: /^Nutrition/ }))
  await click(uses, /Next/)
  return step('Your training')
}

test('the library switch adds the common exercises', async () => {
  const api = startTestApi()
  render(<WelcomePage today="2026-12-16" />)
  const training = await toTraining()
  await userEvent.click(within(training).getByRole('radio', { name: /^Climber(?!,)/ }))
  await userEvent.click(within(training).getByRole('switch', { name: /Also add 46 common exercises/ }))
  await click(training, 'Next: your days')
  await click(training, 'Use this plan')
  await step('Your plan')
  expect((await api.get('/api/exercises')).body).toHaveLength(48) // (two of the plan's are not among the common ones)
})

test('a plan with entries already is refused with a reason; the step can still be skipped', async () => {
  const api = startTestApi()
  await api.post('/api/setup/starter').send({ template: 'climber' })
  render(<WelcomePage today="2026-12-16" />)
  const training = await toTraining()
  await userEvent.click(within(training).getByRole('radio', { name: /^Full body/ }))
  await click(training, 'Next: your days')
  await click(training, 'Use this plan')
  expect(await within(training).findByRole('alert')).toHaveTextContent('has entries already')
  await click(training, 'Skip this step')
  expect(await step('All set')).toBeInTheDocument()
})

test('the OpenNutriTracker import is there from the first step', async () => {
  startTestApi()
  render(<WelcomePage today="2026-12-16" />)
  await click(await step('Welcome'), /I have OpenNutriTracker data/)
  expect(screen.getByRole('heading', { name: 'Import from OpenNutriTracker' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Get started/ })).toBeInTheDocument()
})

test("a member's setup: their own steps, not the instance's (no food data step); an admin's has it", async () => {
  resetAccount()
  await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' })
  await startAccount()
  await signIn('bea', 'beas password')
  const { unmount } = render(<WelcomePage today="2026-12-16" />)
  await click(await step('Welcome'), /Get started/)
  expect(await screen.findByRole('list', { name: 'Step 2 of 5' })).toBeInTheDocument()
  await click(await step('What is it for?'), /Next/)
  await click(await step('About you'), 'Skip this step')
  await click(await step('Your training'), 'Skip this step')
  expect(await step('All set')).toBeInTheDocument()
  unmount()

  await signIn('ann', 'anns password')
  render(<WelcomePage today="2026-12-16" />)
  await click(await step('Welcome'), /Get started/)
  expect(await screen.findByRole('list', { name: 'Step 2 of 6' })).toBeInTheDocument()
})

test('each new step has the focus on its title, so that a screen reader goes on from there; the first is left alone', async () => {
  startTestApi()
  render(<WelcomePage today="2026-12-16" />)
  const heading = async (title: string) => within(await step(title)).getByRole('heading', { name: title })
  expect(await heading('Welcome')).not.toHaveFocus()
  await click(await step('Welcome'), /Get started/)
  expect(await heading('What is it for?')).toHaveFocus()
  await click(await step('What is it for?'), /Next/)
  await click(await step('About you'), 'Skip this step')
  const training = await step('Your training')
  await userEvent.click(within(training).getByRole('radio', { name: /^Bodyweight at home/ }))
  await click(training, 'Next: your days')
  await click(training, 'Use this plan')
  // (The same step, another card. It comes with an answer, not with a click: the focus follows a moment after it is there.)
  const plan = await heading('Your plan')
  await waitFor(() => expect(plan).toHaveFocus())
})
