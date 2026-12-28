// The foods of the app without a server on the page (FoodPacks.tsx), from the states its worker answers.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { FoodPacksStatus, PackProblem } from '../../shared/food-data/packs.ts'
import { scanOutcome } from '../diary/barcode/barcode.ts'
import { FoodSearch } from '../diary/FoodSearch.tsx'
import { setTransport } from '../offline/http.ts'
import { AboutPage } from '../settings/AboutPage.tsx'
import { FoodPacksCard } from './FoodPacks.tsx'

vi.mock('../common/standalone.ts', () => ({ standalone: true }))

const germany = { code: 'DE', name: 'Germany', generic: 'bls' as const }
const france = { code: 'FR', name: 'France', generic: null }
const generic = { source: 'bls' as const, foods: 7140, made: '2026-12-28' }
const products = { source: 'off' as const, foods: 252325, made: '2026-12-28' }
const offer = { ...products, bytes: 11_300_000, room: 131_000_000 }
const status = (now: Partial<FoodPacksStatus> = {}): FoodPacksStatus => ({
  country: germany,
  generic,
  products: null,
  offer,
  list: 'read',
  update: false,
  running: null,
  failed: null,
  ...now,
})

/** A worker that answers with now, and what was asked of it but the reads. */
function worker(now: FoodPacksStatus) {
  const state = { now, asked: [] as string[] }
  onTestFinished(() => setTransport((url, init) => fetch(url, init)))
  setTransport(async (url, init) => {
    const method = init?.method ?? 'GET'
    if (method !== 'GET') state.asked.push(`${method} ${url}${init?.body && init.body !== '{}' ? ` ${init.body}` : ''}`)
    if (url === '/api/foods/country') return Response.json({ code: state.now.country.code, countries: [germany, france] })
    if (url.startsWith('/api/foods/search-other')) return Response.json({ items: [], error: 'unavailable' })
    if (url.startsWith('/api/foods/search'))
      return Response.json({ generic: [], products: [], yours: [], recipes: [], databaseMissing: !state.now.generic, country: state.now.country })
    if (method === 'DELETE') return new Response(null, { status: 204 })
    return Response.json(state.now)
  })
  return state
}
const card = async (now: FoodPacksStatus) => {
  const state = worker(now)
  render(<FoodPacksCard />)
  await screen.findByRole('region', { name: 'Generic foods' })
  return state
}
const productsOf = (country = 'Germany') => within(screen.getByRole('region', { name: `Products in ${country}` }))
const button = (name: string | RegExp) => screen.getByRole('button', { name })

test('the generic foods are there; the products are offered with their size and what they take, and fetched when asked', async () => {
  const state = await card(status())
  expect(screen.getByText('7,140 foods without a brand, from BLS 4.0.')).toBeVisible()
  expect(productsOf().getByText(/^252,325 products .*: 11 MB to download, about 131 MB on this device\. .* takes a few minutes\.$/)).toBeVisible()
  state.now = status({ running: { what: 'products', step: 'fill', done: 63_081, total: 252_325 } })
  await userEvent.click(button('Download 11 MB'))
  expect(state.asked).toEqual(['POST /api/foods/packs'])
  // Read out is only what it is at, not each per cent.
  const at = await screen.findByText('Reading the products')
  expect(at).toHaveRole('status')
  expect(at.parentElement).toHaveTextContent('Reading the products: 24 %')
  expect(screen.getByText(/^This can take a few minutes\./)).toBeVisible()
  expect(screen.queryByRole('button', { name: /^Download/ })).not.toBeInTheDocument()

  state.now = status()
  await userEvent.click(button('Cancel'))
  expect(state.asked.at(-1)).toBe('POST /api/foods/packs/stop')
  expect(await screen.findByRole('button', { name: 'Download 11 MB' })).toBeVisible()
})

test('products that are there: a newer version is offered, and they are removed after asking', async () => {
  const state = await card(status({ products, update: true, offer: { ...offer, made: '2027-01-31' } }))
  expect(productsOf().getByText('252,325 products from Open Food Facts, as of 28 Dec 2026.')).toBeVisible()
  expect(productsOf().getByText('There is a newer version, as of 31 Jan 2027.')).toBeVisible()
  expect(button('Update, 11 MB')).toBeVisible()

  await userEvent.click(button('Remove products'))
  const sure = within(screen.getByRole('group', { name: 'Remove products' }))
  expect(state.asked).toEqual([])
  await userEvent.click(sure.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(button('Remove products'))
  state.now = status()
  await userEvent.click(within(screen.getByRole('group', { name: 'Remove products' })).getByRole('button', { name: 'Remove products' }))
  expect(state.asked).toEqual(['DELETE /api/foods/packs'])
  expect(await screen.findByRole('button', { name: 'Download 11 MB' })).toBeVisible()
})

test('another country: asked first when products go with it; one without generic foods says so', async () => {
  const state = await card(status({ products }))
  await userEvent.selectOptions(screen.getByLabelText('Food country'), 'FR')
  expect(state.asked).toEqual([])
  expect(screen.getByText(/^Switch to France\? The products in Germany are removed from this device\./)).toBeVisible()
  state.now = status({ country: france, generic: null, offer: { ...offer, foods: 2 } })
  await userEvent.click(button('Switch'))
  expect(state.asked).toEqual(['PUT /api/foods/country {"code":"FR"}'])
  expect(await screen.findByText(/^There are none for France: only Germany/)).toBeVisible()

  state.now = status()
  await userEvent.selectOptions(screen.getByLabelText('Food country'), 'DE') // (nothing goes: at once)
  expect(state.asked.at(-1)).toBe('PUT /api/foods/country {"code":"DE"}')
  expect(await screen.findByText(/^7,140 foods/)).toBeVisible()
})

test.each<[PackProblem, RegExp]>([
  ['offline', /no connection/],
  ['gone', /not there any more/],
  ['cutOff', /cut off/],
  ['damaged', /damaged/],
  ['noRoom', /not enough room/],
  ['interrupted', /was closed before/],
  ['newer', /newer version of the app/],
  ['other', /went wrong/],
])('a try that failed (%s) says why, that the products from before are there, and tries again', async (problem, words) => {
  const state = await card(status({ products, update: true, failed: { what: 'products', problem } }))
  const alert = screen.getByRole('alert')
  expect(alert).toHaveTextContent(words)
  expect(alert).toHaveTextContent('The products from before are still here.')
  await userEvent.click(button('Try again'))
  expect(state.asked).toEqual(['POST /api/foods/packs'])
})

test('nothing to offer: whether the site could not be asked, or has none', async () => {
  const state = await card(status({ offer: null, list: 'offline' }))
  expect(productsOf().getByText(/no connection/)).toBeVisible()
  state.now = status({ offer: null })
  render(<FoodPacksCard />)
  expect(await screen.findByText(/^There are none to download for Germany\./)).toBeVisible()
})

test('Open Food Facts out of reach is most likely the connection of this device', async () => {
  worker(status())
  const unreachable = "Open Food Facts can't be reached. Check your internet connection, or try again later."
  render(<FoodSearch query="skyr" onQueryChange={() => {}} onPick={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Other countries' }))
  expect(await screen.findByText(unreachable)).toBeVisible()
  expect(scanOutcome(404, { liveError: 'unavailable' })).toEqual({ action: 'retry', message: expect.stringContaining(unreachable) })
})

test('a search without the products says where they are to be had', async () => {
  worker(status())
  render(<FoodSearch query="skyr" onQueryChange={() => {}} onPick={() => {}} />)
  expect(await screen.findByText(/^The products in Germany are not on this device\. Download them under More → Data/)).toBeVisible()
})

test('More → About says whose foods the site offers, and where the files and their licences are', async () => {
  worker(status())
  render(<AboutPage />)
  expect(await screen.findByText(/product files this site offers are databases made from it, under the same licence/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Files and licences' })).toHaveAttribute('href', '/foods/README.txt')
})
