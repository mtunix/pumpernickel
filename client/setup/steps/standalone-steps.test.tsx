// The setup's steps as the app without a server has them: its products to download, and the app to install.
import { act, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import type { FoodPacksStatus } from '../../../shared/food-data/packs.ts'
import { watchInstallOffer } from '../../common/install.ts'
import { setTransport } from '../../offline/http.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { DoneStep } from './DoneStep.tsx'
import { FoodPacksStep } from './FoodStep.tsx'

vi.mock('../../common/standalone.ts', () => ({ standalone: true }))

const germany = { code: 'DE', name: 'Germany', generic: 'bls' as const }
const products = { source: 'off' as const, foods: 252_325, made: '2026-12-28' }
const without = /^Without them/

/** The food step with the packs in this state, and in that one once the download is asked for. */
async function foodStep(now: Partial<FoodPacksStatus>, asked: Partial<FoodPacksStatus> = {}) {
  const status = {
    country: germany,
    generic: { source: 'bls', foods: 7140, made: '2026-12-28' },
    products: null,
    offer: { ...products, bytes: 11_300_000, room: 131_000_000 },
    list: 'read',
    update: false,
    running: null,
    failed: null,
    ...now,
  }
  onTestFinished(() => setTransport((url, init) => fetch(url, init)))
  setTransport(async (url, init) => {
    if (init?.method === 'POST') Object.assign(status, asked)
    return Response.json(url === '/api/foods/country' ? { code: 'DE', countries: [germany] } : status)
  })
  const onNext = vi.fn()
  render(<FoodPacksStep onNext={onNext} onBack={() => {}} />)
  await screen.findByRole('region', { name: 'Generic foods' })
  return onNext
}

test('the products not downloaded: going on says so, and what is missing then', async () => {
  const onNext = await foodStep({})
  expect(screen.getByText(without)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Go on without products' }))
  expect(onNext).toHaveBeenCalled()
})

test('the download started: just Next, at once', async () => {
  await foodStep({}, { running: { what: 'products', step: 'fill', done: 1, total: 2 } })
  await userEvent.click(screen.getByRole('button', { name: /^Download/ }))
  expect(await screen.findByRole('button', { name: 'Next' })).toBeVisible()
  expect(screen.queryByText(without)).not.toBeInTheDocument()
})

test.each([
  ['downloading', { running: { what: 'products', step: 'fill', done: 1, total: 2 } }],
  ['here', { products }],
  ['none to be had', { offer: null }],
] satisfies [string, Partial<FoodPacksStatus>][])('the products %s: just Next', async (_, now) => {
  await foodStep(now)
  expect(screen.getByRole('button', { name: 'Next' })).toBeVisible()
  expect(screen.queryByText(without)).not.toBeInTheDocument()
})

test('at the end, where the browser offers it, a button installs the app', async () => {
  startTestApi()
  watchInstallOffer()
  render(<DoneStep uses={{ training: true, nutrition: true }} onDone={() => {}} />)
  expect(screen.queryByRole('button', { name: 'Install as an app' })).not.toBeInTheDocument()
  const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => {}) })
  act(() => void window.dispatchEvent(offer))
  await userEvent.click(screen.getByRole('button', { name: 'Install as an app' }))
  expect(offer.prompt).toHaveBeenCalledTimes(1)
})
