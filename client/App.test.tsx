import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { App } from './App.tsx'
import { startTestApi } from './test-api.ts'

afterEach(() => vi.useRealTimers())

test("opens on today's date in local time and switches between pages", async () => {
  startTestApi()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 4, 0, 30)) // 00:30 in Berlin, still 3 Nov in UTC
  render(<App />)

  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('tab', { name: 'Plan' }))
  expect(screen.getByRole('region', { name: 'Monday' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('tab', { name: 'Exercises' }))
  expect(screen.getByRole('heading', { name: 'Exercises' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('tab', { name: 'History' }))
  expect(await screen.findByRole('heading', { name: 'Muscle groups per week' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('tab', { name: 'Today' }))
  expect(screen.getByRole('heading', { name: 'Wednesday 4 November' })).toBeInTheDocument()
})
