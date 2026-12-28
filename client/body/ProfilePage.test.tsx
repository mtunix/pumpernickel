import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { forgetKept } from '../common/person.ts'
import { paceHint } from './profile-form.ts'
import { ProfilePage } from './ProfilePage.tsx'
import { notifySynced } from '../offline/status.ts'
import { startTestApi } from '../testing/test-api.ts'
import { holdRequests } from '../testing/test-requests.ts'

/** A new profile has no sex and goal picked: Save waits for both. */
async function chooseSexAndGoal(sex = 'male', goal = 'lose weight') {
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sex' }), sex)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Goal' }), goal)
}

test('a new profile has sex and goal to choose; Save waits for both', async () => {
  startTestApi()
  render(<ProfilePage today="2026-11-17" />)

  const sex = await screen.findByRole('combobox', { name: 'Sex' })
  expect(sex).toHaveValue('')
  expect(screen.getByRole('combobox', { name: 'Goal' })).toHaveValue('')
  expect(screen.queryByRole('textbox', { name: '% body weight per week' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(screen.getByText('Choose your sex and goal to save.')).toBeInTheDocument()

  await userEvent.selectOptions(sex, 'female')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Goal' }), 'maintain')
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  // Once chosen, the empty choice is gone.
  expect(screen.queryByRole('option', { name: 'Choose…' })).not.toBeInTheDocument()
})

test('an existing profile shows its own sex and goal', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'female', birthDate: '1990-01-01', heightCm: 170, goal: 'gain' })
  render(<ProfilePage today="2026-11-17" />)

  expect(await screen.findByRole('combobox', { name: 'Sex' })).toHaveValue('female')
  expect(screen.getByRole('combobox', { name: 'Goal' })).toHaveValue('gain')
})

test('one form with one Save, which waits for a change; Discard puts the saved values back', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'female', birthDate: '1990-01-01', heightCm: 170, pal: 1.4 })
  render(<ProfilePage today="2026-11-17" />)
  const form = within(await screen.findByRole('form', { name: 'Profile & targets' }))
  const pal = form.getByRole('textbox', { name: 'Activity level (PAL)' })
  const save = form.getByRole('button', { name: 'Save' })
  expect(save).toBeDisabled()
  expect(form.queryByText('Unsaved changes')).not.toBeInTheDocument()

  await userEvent.clear(pal)
  await userEvent.type(pal, '1.6')
  fireEvent.change(form.getByLabelText('Applies from'), { target: { value: '2026-11-10' } })
  expect(form.getByText('Unsaved changes')).toBeInTheDocument()
  expect(save).toBeEnabled()
  await userEvent.click(form.getByRole('button', { name: 'Discard' }))
  expect(pal).toHaveValue('1.4')
  expect(form.getByLabelText('Applies from')).toHaveValue('2026-11-17')
  expect(form.queryByText('Unsaved changes')).not.toBeInTheDocument()
  expect(save).toBeDisabled()

  await userEvent.clear(pal)
  await userEvent.type(pal, '1.5')
  await userEvent.click(save)
  expect(await form.findByRole('status')).toHaveTextContent('Saved. Applies from 17 Nov.')
  expect(form.queryByText('Unsaved changes')).not.toBeInTheDocument()
  expect(save).toBeDisabled()
  expect((await api.get('/api/profile')).body.pal).toBe(1.5)
  await userEvent.type(pal, '5')
  expect(form.queryByRole('status')).not.toBeInTheDocument() // "Saved" is about what was there before
  expect(form.getByText('Unsaved changes')).toBeInTheDocument()
})

test('the adaptive estimate, which applies at once, is not part of the form', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'female', birthDate: '1990-01-01', heightCm: 170 })
  render(<ProfilePage today="2026-11-17" />)
  expect(await screen.findByRole('heading', { name: 'Adaptive estimate' })).toBeInTheDocument()
  expect(within(screen.getByRole('form', { name: 'Profile & targets' })).queryByRole('heading', { name: 'Adaptive estimate' })).not.toBeInTheDocument()
})

test('fills in the profile with the defaults and saves it from today', async () => {
  const api = startTestApi()
  render(<ProfilePage today="2026-11-17" />)

  expect(await screen.findByRole('textbox', { name: 'Activity level (PAL)' })).toHaveValue('1.4')
  expect(screen.getByRole('textbox', { name: 'Protein (g/kg)' })).toHaveValue('2')
  expect(screen.getByRole('textbox', { name: 'Activity kcal added (%)' })).toHaveValue('50')
  await chooseSexAndGoal()
  expect(screen.getByRole('textbox', { name: '% body weight per week' })).toHaveValue('0.5')
  await userEvent.type(screen.getByLabelText('Birth date'), '1990-01-01')
  await userEvent.type(screen.getByRole('textbox', { name: 'Height (cm)' }), '182')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Saved. Applies from 17 Nov.')
  expect((await api.get('/api/profile')).body).toMatchObject({
    validFrom: '2026-11-17',
    sex: 'male',
    birthDate: '1990-01-01',
    heightCm: 182,
    pal: 1.4,
    goal: 'cut',
    ratePct: 0.5,
    activityShare: 0.5,
    adaptiveBaseKcal: null,
    goalWeightKg: null,
  })
})

test('the goal weight is optional', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  render(<ProfilePage today="2026-11-17" />)

  const goal = await screen.findByRole('textbox', { name: 'Goal weight (kg)' })
  expect(goal).toHaveValue('')
  await userEvent.type(goal, '79,5')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
  expect((await api.get('/api/profile')).body.goalWeightKg).toBe(79.5)

  await userEvent.clear(goal)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await vi.waitFor(async () => expect((await api.get('/api/profile')).body.goalWeightKg).toBeNull())
})

test('a change applies from the chosen date; earlier days keep the old settings', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  render(<ProfilePage today="2026-11-17" />)

  expect(await screen.findByText('Current settings apply from 1 Nov.')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Goal' }), 'maintain')
  expect(screen.queryByRole('textbox', { name: '% body weight per week' })).not.toBeInTheDocument()
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Macros as' }), 'ratio')
  await userEvent.clear(screen.getByRole('textbox', { name: 'Protein (%)' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Protein (%)' }), '35')
  await userEvent.clear(screen.getByRole('textbox', { name: 'Carbs (%)' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Carbs (%)' }), '35')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Saved. Applies from 17 Nov.')
  expect(screen.queryByText(/^Current settings apply/)).not.toBeInTheDocument() // (the same, said once)
  expect((await api.get('/api/profile?date=2026-11-16')).body).toMatchObject({ goal: 'cut', macroMode: 'perKg' })
  expect((await api.get('/api/profile?date=2026-11-17')).body).toMatchObject({ goal: 'maintain', macroMode: 'ratio', proteinPct: 35 })
})

test('read again after a sync, what is typed and not saved stays, the other fields follow; saved, they follow too', async () => {
  const api = startTestApi()
  const stored = { validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180, pal: 1.4, goalWeightKg: 80 }
  await api.put('/api/profile').send(stored)
  render(<ProfilePage today="2026-11-17" />)
  const goal = await screen.findByRole('textbox', { name: 'Goal weight (kg)' })
  const pal = screen.getByRole('textbox', { name: 'Activity level (PAL)' })
  await userEvent.clear(goal)
  await userEvent.type(goal, '77')

  await api.put('/api/profile').send({ ...stored, pal: 1.6, goalWeightKg: 79 }) // on another device
  act(() => notifySynced())
  await vi.waitFor(() => expect(pal).toHaveValue('1.6'))
  expect(goal).toHaveValue('77')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Saved. Applies from 17 Nov.')
  expect((await api.get('/api/profile')).body).toMatchObject({ validFrom: '2026-11-17', pal: 1.6, goalWeightKg: 77 })

  await api.put('/api/profile').send({ ...stored, validFrom: '2026-11-17', goalWeightKg: 75 })
  act(() => notifySynced())
  await vi.waitFor(() => expect(goal).toHaveValue('75'))
})

test('settings in force since an earlier year say so', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2025-12-20', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  render(<ProfilePage today="2026-11-17" />)
  expect(await screen.findByText('Current settings apply from 20 Dec 2025.')).toBeInTheDocument()
})

describe('left with something typed and not saved', () => {
  const stored = { validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180, pal: 1.4, goalWeightKg: 80 }
  const pal = () => screen.findByRole('textbox', { name: 'Activity level (PAL)' })
  const goalWeight = () => screen.getByRole('textbox', { name: 'Goal weight (kg)' })

  /** Types a PAL of 1.6 to apply from 20 Nov, goes to another page and back. */
  async function typeAndComeBack() {
    const api = startTestApi()
    await api.put('/api/profile').send(stored)
    const left = render(<ProfilePage today="2026-11-17" />)
    await userEvent.clear(await pal())
    await userEvent.type(await pal(), '1.6')
    fireEvent.change(screen.getByLabelText('Applies from'), { target: { value: '2026-11-20' } })
    left.unmount()
    const { unmount } = render(<ProfilePage today="2026-11-17" />)
    expect(await pal()).toHaveValue('1.6')
    expect(screen.getByLabelText('Applies from')).toHaveValue('2026-11-20')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    return { api, unmount }
  }

  test('it is there on the way back, unsaved and with its date, over a version saved elsewhere meanwhile', async () => {
    const { api, unmount } = await typeAndComeBack()
    await userEvent.clear(goalWeight())
    await userEvent.type(goalWeight(), '80') // as saved: no change of this page
    unmount()
    await api.put('/api/profile').send({ ...stored, validFrom: '2026-11-17', goalWeightKg: 75 })
    render(<ProfilePage today="2026-11-17" />)
    expect(await pal()).toHaveValue('1.6')
    expect(goalWeight()).toHaveValue('75')

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved. Applies from 20 Nov.')
    expect((await api.get('/api/profile?date=2026-11-20')).body).toMatchObject({ pal: 1.6, goalWeightKg: 75 })
  })

  test('saved while the page is left, it is not unsaved again', async () => {
    const { api, unmount } = await typeAndComeBack()
    const saving = holdRequests((request) => request === 'PUT /api/profile')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    unmount()
    await saving.release()
    expect((await api.get('/api/profile?date=2026-11-20')).body.pal).toBe(1.6)
    render(<ProfilePage today="2026-11-17" />)
    // (What was typed is there until the page hears that it is saved and has read the settings again, as below.)
    await vi.waitFor(async () => expect(await pal()).toHaveValue('1.4')) // today's
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  test('back before its save is answered, it is saved there too', async () => {
    const { api, unmount } = await typeAndComeBack()
    const saving = holdRequests((request) => request === 'PUT /api/profile')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    unmount()
    render(<ProfilePage today="2026-11-17" />)
    expect(await pal()).toHaveValue('1.6')
    await saving.release()
    await vi.waitFor(() => expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument())
    await vi.waitFor(async () => expect(await pal()).toHaveValue('1.4')) // today's
    expect(screen.getByText(/Other settings apply from 20 Nov\./)).toBeInTheDocument() // read again
    expect((await api.get('/api/profile?date=2026-11-20')).body.pal).toBe(1.6)
  })

  test('someone else at the app sees nothing of it', async () => {
    const { unmount } = await typeAndComeBack()
    unmount()
    forgetKept() // as a change of person does
    render(<ProfilePage today="2026-11-17" />)
    expect(await pal()).toHaveValue('1.4')
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })
})

test('saved for a date before a later version: the page goes back to the version in force, once it is read again', async () => {
  const api = startTestApi()
  const stored = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
  await api.put('/api/profile').send({ ...stored, validFrom: '2026-11-10', pal: 1.6 })
  render(<ProfilePage today="2026-11-17" />)
  const pal = await screen.findByRole('textbox', { name: 'Activity level (PAL)' })
  await userEvent.clear(pal)
  await userEvent.type(pal, '1.5')
  fireEvent.change(screen.getByLabelText('Applies from'), { target: { value: '2026-11-05' } })
  const toApi = globalThis.fetch
  let readAgain = () => {}
  const held = new Promise<void>((resolve) => (readAgain = resolve))
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') await held
    return toApi(url, init)
  })
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Saved. Applies from 5 Nov.')
  expect(pal).toHaveValue('1.5') // (what was saved, until it is read again: never the values before for a moment)
  readAgain()
  await vi.waitFor(() => expect(pal).toHaveValue('1.6'))
  expect(screen.getByText('Current settings apply from 10 Nov.')).toBeInTheDocument()
  expect((await api.get('/api/profile?date=2026-11-06')).body).toMatchObject({ validFrom: '2026-11-05', pal: 1.5 })
})

describe('several versions', () => {
  const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
  const chooseDate = (date: string) => fireEvent.change(screen.getByLabelText('Applies from'), { target: { value: date } })
  /** Losing weight since 1 Nov, maintaining planned from 1 Jan. */
  async function plannedMaintain() {
    const api = startTestApi()
    await api.put('/api/profile').send({ ...person, validFrom: '2026-11-01', goal: 'cut' })
    await api.put('/api/profile').send({ ...person, validFrom: '2027-01-01', goal: 'maintain', pal: 1.5 })
    render(<ProfilePage today="2026-11-17" />)
    return { api, goal: await screen.findByRole('combobox', { name: 'Goal' }), pal: screen.getByRole('textbox', { name: 'Activity level (PAL)' }) }
  }
  const versionsOf = async (api: ReturnType<typeof startTestApi>) => (await api.get('/api/profile/versions')).body

  test("with a later version planned the form shows today's settings and says so; a change from today keeps the others of today", async () => {
    const { api, goal, pal } = await plannedMaintain()
    expect(goal).toHaveValue('cut')
    expect(screen.getByText('Current settings apply from 1 Nov.')).toBeInTheDocument()
    expect(screen.getByText(/Other settings apply from 1 Jan 2027\./)).toBeInTheDocument()

    await userEvent.clear(pal)
    await userEvent.type(pal, '1.6')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Saved. Applies from 17 Nov.')
    expect(await versionsOf(api)).toMatchObject([
      { validFrom: '2026-11-01', goal: 'cut', pal: 1.4 },
      { validFrom: '2026-11-17', goal: 'cut', pal: 1.6 },
      { validFrom: '2027-01-01', goal: 'maintain', pal: 1.5 },
    ])
  })

  test('another date shows the settings in force then, with what is typed over them', async () => {
    const { goal, pal } = await plannedMaintain()
    chooseDate('2027-01-01')
    expect(goal).toHaveValue('maintain')
    expect(pal).toHaveValue('1.5')
    expect(screen.queryByText(/Other settings apply/)).not.toBeInTheDocument() // (these are they)

    await userEvent.clear(pal)
    await userEvent.type(pal, '1.7')
    chooseDate('2026-10-01') // before the first version: its settings count then too
    expect(goal).toHaveValue('cut')
    expect(pal).toHaveValue('1.7')
    chooseDate('') // the field emptied, as while a date is typed: today's
    expect(goal).toHaveValue('cut')

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(pal).toHaveValue('1.4')
  })

  test("saved for a later date, the form is back at today's settings and names the later ones", async () => {
    const api = startTestApi()
    await api.put('/api/profile').send({ ...person, validFrom: '2026-11-01', goal: 'cut' })
    render(<ProfilePage today="2026-11-17" />)
    const goal = await screen.findByRole('combobox', { name: 'Goal' })
    expect(screen.queryByText(/Other settings apply/)).not.toBeInTheDocument()
    await userEvent.selectOptions(goal, 'maintain')
    chooseDate('2027-01-01')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved. Applies from 1 Jan 2027.')
    await vi.waitFor(() => expect(goal).toHaveValue('cut'))
    expect(screen.getByLabelText('Applies from')).toHaveValue('2026-11-17')
    expect(screen.getByText(/Other settings apply from 1 Jan 2027\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(await versionsOf(api)).toMatchObject([{ goal: 'cut' }, { validFrom: '2027-01-01', goal: 'maintain' }])
  })

  test('an accepted estimate stays with the dates it was accepted for', async () => {
    const api = startTestApi()
    const accepted = { tdeeMode: 'adaptive', adaptiveBaseKcal: 2687, adaptiveActivityKcal: 137 }
    const formula = { tdeeMode: 'formula', adaptiveBaseKcal: null, adaptiveActivityKcal: null }
    await api.put('/api/profile').send({ ...person, validFrom: '2026-11-01' })
    await api.put('/api/profile').send({ ...person, validFrom: '2026-11-10', ...accepted })
    render(<ProfilePage today="2026-11-17" />)
    const pal = await screen.findByRole('textbox', { name: 'Activity level (PAL)' })
    const savePal = async (value: string, date: string, shown: string) => {
      await userEvent.clear(pal)
      await userEvent.type(pal, value)
      chooseDate(date)
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(`Saved. Applies from ${shown}.`))
    }
    await savePal('1.5', '2026-11-05', '5 Nov') // before it was accepted
    await vi.waitFor(() => expect(pal).toHaveValue('1.4'))
    await savePal('1.6', '2026-11-17', '17 Nov')
    expect(await versionsOf(api)).toMatchObject([
      { validFrom: '2026-11-01', ...formula },
      { validFrom: '2026-11-05', pal: 1.5, ...formula },
      { validFrom: '2026-11-10', pal: 1.4, ...accepted },
      { validFrom: '2026-11-17', pal: 1.6, ...accepted },
    ])
  })

  test('the only version starts later: its settings count until then too, so no others are named', async () => {
    const api = startTestApi()
    await api.put('/api/profile').send({ ...person, validFrom: '2027-01-01', goal: 'maintain' })
    render(<ProfilePage today="2026-11-17" />)
    expect(await screen.findByRole('combobox', { name: 'Goal' })).toHaveValue('maintain')
    expect(screen.queryByText(/Other settings apply/)).not.toBeInTheDocument()
  })

  test('offline on a later day the page still opens with the settings loaded before', async () => {
    const api = startTestApi()
    await api.put('/api/profile').send({ ...person, validFrom: '2026-11-01', pal: 1.6 })
    const { unmount } = render(<ProfilePage today="2026-11-17" />)
    await screen.findByRole('textbox', { name: 'Activity level (PAL)' })
    unmount()
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
    render(<ProfilePage today="2026-11-18" />)
    expect(await screen.findByRole('textbox', { name: 'Activity level (PAL)' })).toHaveValue('1.6')
  })
})

test('offline and never loaded: says so, instead of an empty page', async () => {
  startTestApi()
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  forgetKept()
  render(<ProfilePage today="2026-11-17" />)
  expect(await screen.findByText(/hasn't been loaded on this phone yet/)).toBeInTheDocument()
})

test('says why a profile is refused', async () => {
  startTestApi()
  render(<ProfilePage today="2026-11-17" />)
  await screen.findByRole('textbox', { name: 'Height (cm)' })

  await chooseSexAndGoal()
  await userEvent.type(screen.getByLabelText('Birth date'), '1990-01-01')
  await userEvent.type(screen.getByRole('textbox', { name: 'Height (cm)' }), '18') // too short
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('The height must be between 100 and 250 cm.')
  await userEvent.type(screen.getByRole('textbox', { name: 'Height (cm)' }), '0') // being corrected
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('an accepted adaptive base can be entered', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-17', sex: 'female', birthDate: '1992-01-01', heightCm: 168 })
  render(<ProfilePage today="2026-11-17" />)

  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Base from' }), 'adaptive')
  await userEvent.type(screen.getByRole('textbox', { name: 'Accepted TDEE (kcal)' }), '2350')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await screen.findByRole('status')
  expect((await api.get('/api/profile')).body).toMatchObject({ sex: 'female', tdeeMode: 'adaptive', adaptiveBaseKcal: 2350 })
})

const weight = { kg: 81.3, asOf: '2026-11-17', count: 7, fewDataPoints: false, weighIn: 81, changeKg: null, changePct: null }

test('the pace hint says what the percentage or the kcal mean for the 7-day weight', () => {
  expect(paceHint('cut', 'rate', '0.5', weight)).toBe(
    '= lose 0.41 kg a week, about 447 kcal a day below your base; 1.74 kg a month. Based on 81.3 kg (7-day average).',
  )
  expect(paceHint('gain', 'rate', '0,25', weight)).toBe(
    '= gain 0.2 kg a week, about 224 kcal a day above your base; 0.87 kg a month. Based on 81.3 kg (7-day average).',
  )
  expect(paceHint('cut', 'kcal', '500', weight)).toBe('= lose 0.45 kg a week (0.56 % of 81.3 kg); 1.95 kg a month. Based on 81.3 kg (7-day average).')
  expect(paceHint('cut', 'rate', '0.5', null)).toBe('Add a weigh-in to see this in kg and kcal.')
  expect(paceHint('maintain', 'rate', '0.5', weight)).toBeUndefined()
  expect(paceHint('cut', 'rate', '', weight)).toBeUndefined()
})

test('the pace hint follows the typed value and uses the 7-day average weight', async () => {
  const api = startTestApi()
  for (const [date, kg] of [
    ['2026-11-15', 80.2],
    ['2026-11-16', 80],
    ['2026-11-17', 79.8],
  ] as const)
    await api.put(`/api/weights/${date}`).send({ kg })
  render(<ProfilePage today="2026-11-17" />)
  await screen.findByRole('combobox', { name: 'Goal' })
  await chooseSexAndGoal()

  expect(await screen.findByText(/= lose 0\.4 kg a week, about 440 kcal a day below your base/)).toHaveTextContent('Based on 80 kg (7-day average).')
  const rate = screen.getByRole('textbox', { name: '% body weight per week' })
  await userEvent.clear(rate)
  await userEvent.type(rate, '1')
  expect(screen.getByText(/= lose 0\.8 kg a week, about 880 kcal a day below your base/)).toBeInTheDocument()
})
