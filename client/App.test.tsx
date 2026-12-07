import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { App } from './App.tsx'
import { startTestApi } from './test-api.ts'

afterEach(() => vi.useRealTimers())

const nav = () => within(screen.getByRole('navigation', { name: 'Main' }))

test("opens on today's date in local time and switches pages with the bottom bar", async () => {
  startTestApi()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 4, 0, 30)) // 00:30 in Berlin, still 3 Nov in UTC
  render(<App />)

  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()
  expect(nav().getByRole('button', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('heading', { name: 'Set up your profile' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'Training' }))
  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()
  expect(await screen.findByText('Nothing planned.')).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'History' }))
  expect(await screen.findByRole('heading', { name: 'Muscle groups per week' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'More' }))
  await userEvent.click(screen.getByRole('button', { name: /^Plan/ }))
  expect(screen.getByRole('heading', { level: 1, name: 'Plan' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Monday' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: /^Exercises/ }))
  expect(screen.getByRole('heading', { level: 2, name: 'Exercises' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: /^Foods/ }))
  expect(screen.getByRole('heading', { level: 1, name: 'Foods' })).toBeInTheDocument()
  expect(await screen.findByText(/^No foods yet/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: /^Data/ }))
  expect(screen.getByRole('link', { name: 'Food diary (CSV)' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'Today' }))
  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Breakfast' })).toBeInTheDocument()
})

test('the profile prompt on Today opens the profile, and the training link the Training page', async () => {
  startTestApi()
  render(<App />)

  await userEvent.click(await screen.findByRole('button', { name: 'Set up profile' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Profile & targets' })).toBeInTheDocument()
  expect(nav().getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('textbox', { name: 'Height (cm)' })).toBeInTheDocument()
  expect(await screen.findByRole('form', { name: 'Meal names' })).toBeInTheDocument()

  await userEvent.click(nav().getByRole('button', { name: 'Today' }))
  await userEvent.click(screen.getByRole('button', { name: "Today's training" }))
  expect(nav().getByRole('button', { name: 'Training' })).toHaveAttribute('aria-current', 'page')
})
