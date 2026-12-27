import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { SettingsPage } from './SettingsPage.tsx'
import { personalKey } from '../common/person.ts'
import { showTestPerson, startTestApi } from '../testing/test-api.ts'

test('the rest timer: silent until chosen otherwise, saved for every phone and kept for the next start', async () => {
  const api = startTestApi()
  const me = await showTestPerson(api)
  render(<SettingsPage />)
  const choices = within(screen.getByRole('radiogroup', { name: 'Rest timer' }))
  expect(choices.getByRole('radio', { name: /^Silent/ })).toBeChecked()
  await userEvent.click(choices.getByRole('radio', { name: /^With sound/ }))
  await waitFor(() => expect(choices.getByRole('radio', { name: /^With sound/ })).toBeChecked())
  expect((await api.get('/api/settings')).body.restTimer).toBe('sound')
  expect(localStorage.getItem(personalKey(me.id, 'rest-timer'))).toBe('sound')
})

test('the meal names and the reminders are here too', async () => {
  startTestApi()
  render(<SettingsPage />)
  expect(await screen.findByRole('form', { name: 'Meal names' })).toBeInTheDocument()
  expect(await screen.findByRole('form', { name: 'Reminders' })).toBeInTheDocument()
})
