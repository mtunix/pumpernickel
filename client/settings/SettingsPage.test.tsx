import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { SettingsPage } from './SettingsPage.tsx'
import { personalKey } from '../common/person.ts'
import { showTestPerson, startTestApi } from '../testing/test-api.ts'
import { holdRequests } from '../testing/test-requests.ts'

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

test('the waist: asked for every week until chosen otherwise, saved for every phone and kept for the next start', async () => {
  const api = startTestApi()
  const me = await showTestPerson(api)
  render(<SettingsPage />)
  const choices = within(screen.getByRole('radiogroup', { name: 'Waist' }))
  expect(choices.getByRole('radio', { name: 'Every week' })).toBeChecked()
  await userEvent.click(choices.getByRole('radio', { name: 'Every 2 weeks' }))
  await waitFor(() => expect(choices.getByRole('radio', { name: 'Every 2 weeks' })).toBeChecked())
  expect((await api.get('/api/settings')).body.waistEvery).toBe(14)
  expect(localStorage.getItem(personalKey(me.id, 'waist-every'))).toBe('14')
  await userEvent.click(choices.getByRole('radio', { name: /^Off/ }))
  await waitFor(() => expect(choices.getByRole('radio', { name: /^Off/ })).toBeChecked())
  expect((await api.get('/api/settings')).body.waistEvery).toBeNull()
  expect(localStorage.getItem(personalKey(me.id, 'waist-every'))).toBe('off')
})

test('two choices one after the other, the first answered late: the last one stands, here and on the server', async () => {
  const api = startTestApi()
  await showTestPerson(api)
  render(<SettingsPage />)
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let changes = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT' && ++changes === 1) await released
    return toApi(url, init)
  })
  const language = (name: RegExp) => screen.getByRole('radio', { name })
  await userEvent.click(language(/^English \(US\)/))
  await userEvent.click(language(/^English \(UK\)/))
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  release()
  await waitFor(async () => expect((await api.get('/api/settings')).body.language).toBe('en-GB'))
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(language(/^English \(UK\)/)).toBeChecked()
  expect((await api.get('/api/settings')).body.language).toBe('en-GB')
})

/** Every change of the settings waits until release, then goes to the API; those numbered in failing (1: the first) are lost. */
function holdChanges(failing: number[] = []) {
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let changes = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      const lost = failing.includes(++changes)
      await released
      if (lost) throw new TypeError('Failed to fetch')
    }
    return toApi(url, init)
  })
  return async () => {
    release()
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
  }
}

test('imperial, then metric again before the answer: metric, here and on the server', async () => {
  const api = startTestApi()
  await showTestPerson(api)
  render(<SettingsPage />)
  const release = holdChanges()
  await userEvent.click(screen.getByRole('radio', { name: /^Imperial/ }))
  expect(screen.getByRole('radio', { name: /^Imperial/ })).toBeChecked() // at once
  await userEvent.click(screen.getByRole('radio', { name: /^Metric/ }))
  await release()
  expect((await api.get('/api/settings')).body.units).toBe('metric')
  expect(screen.getByRole('radio', { name: /^Metric/ })).toBeChecked()
})

test('imperial, the page left and opened again, then metric before the first answer: still one after the other', async () => {
  const api = startTestApi()
  await showTestPerson(api)
  const first = render(<SettingsPage />)
  const release = holdChanges()
  const held = globalThis.fetch
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') sent.push(JSON.parse(init.body as string))
    return held(url, init)
  })
  await userEvent.click(screen.getByRole('radio', { name: /^Imperial/ }))
  first.unmount()
  render(<SettingsPage />)
  await userEvent.click(screen.getByRole('radio', { name: /^Metric/ }))
  expect(sent).toEqual([{ units: 'imperial' }])
  await release()
  expect(sent).toEqual([{ units: 'imperial' }, { units: 'metric' }])
  expect((await api.get('/api/settings')).body.units).toBe('metric')
  expect(screen.getByRole('radio', { name: /^Metric/ })).toBeChecked()
})

test('a choice saved and the next one not: the page shows what the server has, and the error', async () => {
  const api = startTestApi()
  await showTestPerson(api)
  render(<SettingsPage />)
  const choices = within(screen.getByRole('radiogroup', { name: 'Rest timer' }))
  const release = holdChanges([2, 3])
  await userEvent.click(choices.getByRole('radio', { name: /^Off/ }))
  await userEvent.click(choices.getByRole('radio', { name: /^With sound/ }))
  await release()
  expect((await api.get('/api/settings')).body.restTimer).toBe('off')
  expect(choices.getByRole('radio', { name: /^Off/ })).toBeChecked()
  expect(screen.getByRole('alert')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('radio', { name: /^English \(US\)/ })) // the only one, lost: back to the one before
  await waitFor(() => expect(screen.getByRole('radio', { name: /^Automatic/ })).toBeChecked())
  expect((await api.get('/api/settings')).body.language).toBe('auto')
})

test('the meal names and the reminders are here too', async () => {
  startTestApi()
  render(<SettingsPage />)
  expect(await screen.findByRole('form', { name: 'Meal names' })).toBeInTheDocument()
  expect(await screen.findByRole('form', { name: 'Reminders' })).toBeInTheDocument()
})

test('meal names and reminders: what is typed while they are being saved stays, unsaved', async () => {
  const api = startTestApi()
  render(<SettingsPage />)
  const meals = within(await screen.findByRole('form', { name: 'Meal names' }))
  const reminders = within(await screen.findByRole('form', { name: 'Reminders' }))
  await userEvent.type(meals.getByRole('textbox', { name: 'Name of meal 1' }), ' early')
  await userEvent.click(reminders.getByRole('switch', { name: 'Reminders on' }))
  const topic = reminders.getByRole('textbox', { name: 'Topic' })
  await userEvent.type(topic, '-mine')

  const saving = holdRequests((request) => request.startsWith('PUT '))
  await userEvent.click(meals.getByRole('button', { name: 'Save meal names' }))
  await userEvent.type(meals.getByRole('textbox', { name: 'Name of meal 2' }), ' late')
  await saving.release()
  expect(meals.getByRole('textbox', { name: 'Name of meal 2' })).toHaveValue('Lunch late')
  expect(meals.getByRole('button', { name: 'Save meal names' })).toBeEnabled()

  await userEvent.click(reminders.getByRole('button', { name: 'Save reminders' }))
  await userEvent.type(topic, '-phone')
  await saving.release()
  expect(topic).toHaveValue('training-mine-phone')
  expect(reminders.getByRole('button', { name: 'Save reminders' })).toBeEnabled()
  expect((await api.get('/api/meals')).body.slice(0, 2).map((meal: { name: string }) => meal.name)).toEqual(['Breakfast early', 'Lunch'])
  expect((await api.get('/api/reminders')).body.topic).toBe('training-mine')
})
