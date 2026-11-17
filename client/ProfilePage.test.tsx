import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ProfilePage } from './ProfilePage.tsx'
import { startTestApi } from './test-api.ts'

test('fills in the profile with the defaults and saves it from today', async () => {
  const api = startTestApi()
  render(<ProfilePage today="2026-11-17" />)

  expect(await screen.findByRole('textbox', { name: 'Activity level (PAL)' })).toHaveValue('1.4')
  expect(screen.getByRole('textbox', { name: 'Protein (g/kg)' })).toHaveValue('2')
  expect(screen.getByRole('textbox', { name: '% body weight per week' })).toHaveValue('0.5')
  expect(screen.getByRole('textbox', { name: 'Activity kcal added (%)' })).toHaveValue('50')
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
  })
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

  expect(await screen.findByText('Current settings apply from 17 Nov.')).toBeInTheDocument()
  expect((await api.get('/api/profile?date=2026-11-16')).body).toMatchObject({ goal: 'cut', macroMode: 'perKg' })
  expect((await api.get('/api/profile?date=2026-11-17')).body).toMatchObject({ goal: 'maintain', macroMode: 'ratio', proteinPct: 35 })
})

test('says why a profile is refused', async () => {
  startTestApi()
  render(<ProfilePage today="2026-11-17" />)
  await screen.findByRole('textbox', { name: 'Height (cm)' })

  await userEvent.type(screen.getByLabelText('Birth date'), '1990-01-01')
  await userEvent.type(screen.getByRole('textbox', { name: 'Height (cm)' }), '18') // too short
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(/CHECK constraint/)
})

test('an accepted adaptive base can be entered', async () => {
  const api = startTestApi()
  await api.put('/api/profile').send({ validFrom: '2026-11-17', sex: 'female', birthDate: '1992-01-01', heightCm: 168 })
  render(<ProfilePage today="2026-11-17" />)

  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Base from' }), 'adaptive')
  await userEvent.type(screen.getByRole('textbox', { name: 'Accepted base (kcal)' }), '2350')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await screen.findByRole('status')
  expect((await api.get('/api/profile')).body).toMatchObject({ sex: 'female', tdeeMode: 'adaptive', adaptiveBaseKcal: 2350 })
})
