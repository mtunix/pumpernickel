// Language & format on the client: the setting (More → Settings, the setup's first question), kept for the next
// start, 'auto' from the browser; dates, times and numbers per locale; every German text there.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { App } from '../app/App.tsx'
import { formatDay, formatDayRange, formatShortDate, formatShortDay, formatTime, formatWeekdayShort, weekdayName } from '../common/dates.ts'
import { WelcomePage } from '../setup/WelcomePage.tsx'
import { PlanPage } from '../training/plan/PlanPage.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { formatNumber } from '../common/units.ts'
import { getLanguageSetting, getLocale, getT, loadLanguage, setLanguage } from './index.ts'

const browser = (languages: string[]) => Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true })

test('the German texts have every key of the English ones, each of the same kind (tsc checks it too)', async () => {
  const shape = (value: unknown): unknown =>
    typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)])) : typeof value
  expect(shape(await loadLanguage('de'))).toEqual(shape(await loadLanguage('en')))
})

test('auto follows the browser: German as de-DE, en-US as en-US, else en-GB', () => {
  browser(['de-AT', 'en'])
  setLanguage('auto')
  expect(getLocale()).toBe('de-DE')
  expect(getT().app.tabs.history).toBe('Verlauf')
  browser(['en-US'])
  setLanguage('auto')
  expect(getLocale()).toBe('en-US')
  browser(['fr-FR'])
  setLanguage('auto')
  expect(getLocale()).toBe('en-GB')
  expect(document.documentElement.lang).toBe('en-GB')
})

test('one of a thing is in the singular on History', async () => {
  for (const [language, days, sets, cell] of [
    ['en-GB', '1 training day in 8 weeks', '1 set, RPE 8', 'Chest, week of 2 Nov: 1 set'],
    ['de-DE', '1 Trainingstag in 8 Wochen', '1 Satz, RPE 8', 'Chest, Woche ab 2 Nov: 1 Satz'],
  ] as const) {
    setLanguage(language)
    const { trainingDays, groupWeeks } = getT().history
    expect([trainingDays.count(1, 8), trainingDays.sets(1, 8), groupWeeks.cell('Chest', '2 Nov', '1')]).toEqual([days, sets, cell])
  }
})

test('dates and times per locale; the week starts on Monday', () => {
  setLanguage('en-GB')
  expect(formatWeekdayShort('2026-12-16')).toBe('Wed 16 Dec')
  expect(formatDay('2026-12-16')).toBe('Wednesday 16 December')
  expect(formatDayRange('2026-11-09', '2026-11-15')).toBe('9–15 Nov')
  expect(formatDayRange('2026-10-27', '2026-11-02')).toBe('27 Oct – 2 Nov')
  expect(formatTime('20:00')).toBe('20:00')
  expect(formatTime('9:05')).toBe('09:05')
  expect(weekdayName(1)).toBe('Monday')

  setLanguage('en-US')
  expect(formatWeekdayShort('2026-12-16')).toBe('Wed, Dec 16')
  expect(formatDay('2026-12-16')).toBe('Wednesday, December 16')
  expect(formatShortDate('2026-12-07')).toBe('Dec 7, 2026')
  expect(formatDayRange('2026-11-09', '2026-11-15')).toBe('Nov 9–15')
  expect(formatTime('20:00')).toMatch(/^8:00\sPM$/)
  expect(formatTime('09:05')).toMatch(/^9:05\sAM$/)
  expect(formatNumber(1234.5)).toBe('1234.5')

  setLanguage('de-DE')
  expect(formatWeekdayShort('2026-12-16')).toBe('Mi., 16. Dez.')
  expect(formatDay('2026-12-16')).toBe('Mittwoch, 16. Dezember')
  expect(formatShortDay('2026-12-16')).toBe('16. Dez.')
  expect(formatDayRange('2026-11-09', '2026-11-15')).toBe('9.–15. Nov.')
  expect(formatTime('20:00')).toBe('20:00')
  expect(weekdayName(1)).toBe('Montag')
  expect(weekdayName(7, 'short')).toBe('So')
  expect(formatNumber(1234.5)).toBe('1.234,5')
})

test('More → Settings switches the language at once, saved for every phone and kept for the next start', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  window.history.replaceState(null, '', '/more/settings')
  render(<App />)

  const language = within(await screen.findByRole('radiogroup', { name: 'Language & format' }))
  expect(language.getByRole('radio', { name: 'Automatic (browser)' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('region', { name: 'Language & format' })).toHaveTextContent('1234.5')
  await userEvent.click(language.getByRole('radio', { name: 'Deutsch' }))

  expect(await screen.findByRole('heading', { name: 'Einstellungen' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Heute' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Verlauf' })).toBeInTheDocument()
  const german = within(screen.getByRole('radiogroup', { name: 'Sprache & Format' }))
  expect(german.getByRole('radio', { name: 'Deutsch' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('region', { name: 'Sprache & Format' })).toHaveTextContent('1.234,5')
  expect(screen.getByRole('radiogroup', { name: 'Einheiten' })).toBeInTheDocument()
  const saved = { units: 'metric', language: 'de-DE', theme: 'pumpernickel', restTimer: 'silent', secondarySets: 'full', equipment: null, waistEvery: 7 }
  await waitFor(async () => expect((await api.get('/api/settings')).body).toEqual(saved))
  expect(localStorage.getItem('language')).toBe('de-DE') // the next start (also offline) begins in German
  expect(document.documentElement.lang).toBe('de-DE')

  await userEvent.click(german.getByRole('radio', { name: 'English (US)' }))
  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
  await waitFor(async () => expect((await api.get('/api/settings')).body.language).toBe('en-US'))
})

test('English (US) says vacation where English (UK) says holiday, switched at once', async () => {
  const api = startTestApi()
  await api.post('/api/holidays').send({ startsOn: '2026-03-02', endsOn: '2026-03-08', note: '' })
  render(<PlanPage />)
  await userEvent.click(within(await screen.findByRole('region', { name: 'Holidays' })).getByRole('button', { name: '2 Mar 2026 – 8 Mar 2026' }))
  expect(await screen.findByRole('heading', { name: 'Holiday 2 Mar 2026 – 8 Mar 2026' })).toBeInTheDocument()

  act(() => setLanguage('en-US'))

  expect(screen.getByRole('heading', { name: 'Vacation Mar 2, 2026 – Mar 8, 2026' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Vacations' })).toHaveTextContent('New vacation')
})

test('English (US) has no "holiday" in any text: it says vacation', () => {
  /** The paths of the texts that say holiday (functions with text put in). */
  const sayingHoliday = (texts: unknown, path = ''): string[] => {
    if (typeof texts === 'string') return /holiday/i.test(texts) ? [path] : []
    if (typeof texts === 'function') {
      let said: unknown
      try {
        said = texts('x', 'y', 'z')
      } catch {
        return [] // (a function of numbers or lists)
      }
      return sayingHoliday(said, path)
    }
    if (typeof texts !== 'object' || texts === null) return []
    return Object.entries(texts).flatMap(([key, inner]) => sayingHoliday(inner, path ? `${path}.${key}` : key))
  }
  setLanguage('en-GB')
  expect(sayingHoliday(getT())).toContain('plan.holiday.title') // (the walk finds them)
  setLanguage('en-US')
  expect(sayingHoliday(getT())).toEqual([])
})

test('a start takes the language saved on the server (changed on another phone)', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  await api.put('/api/settings').send({ language: 'de-DE' })
  window.history.replaceState(null, '', '/more')
  render(<App />)
  expect(await screen.findByRole('button', { name: /^Einstellungen/ })).toBeInTheDocument()
  expect(getLanguageSetting()).toBe('de-DE')
})

test('the server answers in the language shown (Accept-Language), here an error in German', async () => {
  const api = startTestApi()
  await api.put('/api/setup').send({ done: true })
  setLanguage('de-DE')
  const { send } = await import('../offline/http.ts')
  await expect(send('PUT', '/api/weights/2026-12-16', { kg: 5 })).rejects.toThrow(/20 und 400 kg/)
})

test('the setup asks for the language first, preselected from the browser', async () => {
  browser(['de-DE', 'de'])
  setLanguage('auto')
  const api = startTestApi()
  window.history.replaceState(null, '', '/welcome')
  render(<WelcomePage today="2026-12-16" />)

  const language = within(await screen.findByRole('radiogroup', { name: 'Sprache & Format' }))
  expect(language.getByRole('radio', { name: 'Deutsch' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getAllByRole('radio')[0]).toHaveAccessibleName('English (UK)') // the very first choice

  await userEvent.click(language.getByRole('radio', { name: 'English (UK)' }))
  expect(await screen.findByRole('radiogroup', { name: 'Language & format' })).toBeInTheDocument()
  await waitFor(async () => expect((await api.get('/api/settings')).body.language).toBe('en-GB'))
  expect(getLanguageSetting()).toBe('en-GB')
})
