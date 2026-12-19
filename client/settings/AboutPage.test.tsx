// More → About's version: from the server's health check, the last one seen when offline (the service worker never
// keeps /api/health), nothing when none is known. The tests talk to the real API (testing/test-api.ts).
import { render, screen } from '@testing-library/react'
import pkg from '../../package.json' with { type: 'json' }
import { AboutPage } from './AboutPage.tsx'
import { setStatus } from '../offline/status.ts'
import { startTestApi } from '../testing/test-api.ts'
import { settleRequests } from '../testing/test-requests.ts'

const noNetwork = vi.fn(async () => {
  throw new TypeError('Failed to fetch')
})

beforeEach(() => {
  localStorage.clear()
  setStatus({ online: true, stale: false })
})
afterEach(() => vi.unstubAllEnvs())

test('shows the version the server reports and remembers it', async () => {
  vi.stubEnv('APP_VERSION', '0.1.0-edge+0748c39')
  startTestApi()
  render(<AboutPage />)
  expect(await screen.findByText('Version 0.1.0-edge+0748c39')).toBeInTheDocument()
  expect(localStorage.getItem('appVersion')).toBe('0.1.0-edge+0748c39')
})

test("a server built without APP_VERSION says package.json's version with -dev", async () => {
  vi.stubEnv('APP_VERSION', '')
  startTestApi()
  render(<AboutPage />)
  expect(await screen.findByText(`Version ${pkg.version}-dev`)).toBeInTheDocument()
})

test('offline: the last version seen, or none, and never an error', async () => {
  noNetwork.mockClear()
  vi.stubGlobal('fetch', noNetwork)
  const { unmount } = render(<AboutPage />)
  await vi.waitFor(() => expect(noNetwork).toHaveBeenCalled()) // it asked, and the answer failed
  await settleRequests()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByText(/^Version /)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Source code' })).toBeInTheDocument()
  expect(screen.queryByText(/couldn.t|not loaded|failed/i)).not.toBeInTheDocument()
  unmount()

  localStorage.setItem('appVersion', '0.1.0')
  render(<AboutPage />)
  expect(screen.getByText('Version 0.1.0')).toBeInTheDocument()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.getByText('Version 0.1.0')).toBeInTheDocument()
})

test('a newer server replaces the remembered version', async () => {
  localStorage.setItem('appVersion', '0.1.0')
  vi.stubEnv('APP_VERSION', '0.2.0')
  startTestApi()
  render(<AboutPage />)
  expect(await screen.findByText('Version 0.2.0')).toBeInTheDocument()
  expect(screen.queryByText('Version 0.1.0')).not.toBeInTheDocument()
  expect(localStorage.getItem('appVersion')).toBe('0.2.0')
})
