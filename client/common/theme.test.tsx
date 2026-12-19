// The colour theme: chosen in More → Settings, saved for every phone, shown at once and kept for the next start; an
// id this build has no theme for shows the default.
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { applySettings } from '../app/app-settings.ts'
import { App } from '../app/App.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { getThemeId } from './theme.ts'

const themeCss = () => document.getElementById('theme-colors')?.textContent ?? ''

async function openSettings() {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  window.history.replaceState(null, '', '/more/settings')
  render(<App />)
  return { api, themes: within(await screen.findByRole('radiogroup', { name: 'Theme' })) }
}

test('More → Settings → Theme: Pumpernickel until changed; Rye Field shown at once and saved for every phone', async () => {
  const { api, themes } = await openSettings()
  expect(themes.getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Pumpernickel', 'Rye Field'])
  expect(themes.getByRole('radio', { name: 'Pumpernickel' })).toHaveAttribute('aria-checked', 'true')

  await userEvent.click(themes.getByRole('radio', { name: 'Rye Field' }))

  // (the settings loaded at the start may answer after the tap; the save's answer shows Rye Field again)
  await waitFor(() => expect(themes.getByRole('radio', { name: 'Rye Field' })).toHaveAttribute('aria-checked', 'true'))
  expect(themeCss()).toContain('--primary: #4f6b3a;') // Rye Field's green, light mode
  expect(themeCss()).toContain('--primary: #9dbb7e;') // and dark mode
  expect(localStorage.getItem('theme')).toBe('rye-field') // the next start (also offline) begins with it
  await waitFor(async () => expect((await api.get('/api/settings')).body.theme).toBe('rye-field'))
})

test('a theme this build does not have (from another phone) shows as the default', async () => {
  applySettings({ theme: 'community-theme' })
  expect(getThemeId()).toBe('community-theme') // kept, in case the theme is added again
  expect(themeCss()).toContain('--primary: #6b4528;') // Pumpernickel's brown
  const { themes } = await openSettings()
  expect(themes.getByRole('radio', { name: 'Pumpernickel' })).toHaveAttribute('aria-checked', 'true')
})
