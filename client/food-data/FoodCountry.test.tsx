import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { FoodDatabaseCard } from './FoodDatabaseCard.tsx'
import { FoodSearch } from '../diary/FoodSearch.tsx'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { startAccountsTestApi, startTestApi } from '../testing/test-api.ts'
import { resetAccount, signIn, startAccount } from '../accounts/account.ts'
import type { FoodImportRunner } from '../../server/food-data/import-runner.ts'

let germanDb: string
let britishDb: string
let frenchDb: string
beforeAll(async () => {
  germanDb = await buildTestFoodsDb()
  britishDb = await buildTestFoodsDb('GB')
  frenchDb = await buildTestFoodsDb('FR')
})

function renderSearch(query: string) {
  render(<FoodSearch query={query} onQueryChange={() => {}} onPick={() => {}} />)
}

/** Answers every request with this JSON, e.g. a search answer without the country (offline, or an old one). */
function answerWith(body: unknown) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

describe('food search by country', () => {
  test('the products group and the credits name the food country', async () => {
    startTestApi({ dbPath: frenchDb, envCountry: 'FR' })
    renderSearch('hafer')
    const products = within(await screen.findByRole('region', { name: 'Products in France' }))
    expect(products.getByRole('button', { name: /Kernige Haferflocken/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Generic/ })).not.toBeInTheDocument()
    expect(screen.getByText('Food data: the Open Food Facts contributors (ODbL). More → About.')).toBeInTheDocument()
  })

  test('in the United Kingdom: Generic (USDA) and its credits', async () => {
    startTestApi({ dbPath: britishDb, envCountry: 'GB' })
    renderSearch('apple raw')
    const generic = within(await screen.findByRole('region', { name: 'Generic (USDA)' }))
    expect(generic.getAllByRole('button')[0]).toHaveTextContent(/^Apples, raw, with skin\s*USDA\s*52 kcal/)
    expect(screen.queryByRole('region', { name: 'Generic (BLS)' })).not.toBeInTheDocument()
    expect(screen.getByText('Food data: USDA FoodData Central (public domain) and the Open Food Facts contributors (ODbL). More → About.')).toBeInTheDocument()
  })

  test('in Germany as before: Generic (BLS), Products in Germany, both credits', async () => {
    startTestApi({ dbPath: germanDb })
    renderSearch('apfel')
    expect(await screen.findByRole('region', { name: 'Generic (BLS)' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Products in Germany' })).toBeInTheDocument()
    expect(screen.getByText(/^Food data: BLS 4\.0 © Max Rubner-Institut \(CC BY 4\.0\) and the Open Food Facts/)).toBeInTheDocument()
  })

  test('nothing found names the country', async () => {
    startTestApi({ dbPath: britishDb, envCountry: 'GB' })
    renderSearch('xyzzy')
    expect(await screen.findByText('Nothing found in the United Kingdom. Try other words or the other countries.')).toBeInTheDocument()
  })

  test('an answer without the country has neutral words', async () => {
    const product = {
      id: 'off:20283360',
      source: 'off',
      name: 'Kernige Haferflocken',
      brand: null,
      barcodes: [],
      unit: 'g',
      nutrients: { kcal: 372, protein: 13.5 },
      portions: [],
      countries: [],
    }
    answerWith({ yours: [], generic: [], products: [product], databaseMissing: false })
    renderSearch('kern')
    expect(await screen.findByRole('region', { name: 'Products' })).toHaveTextContent('Kernige Haferflocken')
  })

  test('an old answer without products or country: nothing found, in neutral words', async () => {
    answerWith({ yours: [], generic: [], germany: [], databaseMissing: false })
    renderSearch('kern')
    expect(await screen.findByText('Nothing found. Try other words or the other countries.')).toBeInTheDocument()
  })

  test('a food database for another country: only your foods, and what to do', async () => {
    startTestApi({ dbPath: germanDb, envCountry: 'FR' })
    renderSearch('apfel')
    expect(await screen.findByText('Only your own foods are searched. The food database is for Germany; it needs rebuilding for France.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Generic (BLS)' })).not.toBeInTheDocument()
  })
})

describe('More → Data: food database', () => {
  test('which country it is for, when it was imported and what it holds', async () => {
    startTestApi({ dbPath: germanDb })
    render(<FoodDatabaseCard />)
    expect(await screen.findByText(/^For Germany, imported \d{1,2} \w+ \d{4}\.$/)).toBeInTheDocument()
    expect(screen.getByText('BLS 4.0: 11 generic foods')).toBeInTheDocument()
    expect(screen.queryByText(/^USDA/)).not.toBeInTheDocument()
    expect(screen.getByText('Open Food Facts: 10 products')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Food country' })).toHaveValue('DE')
  })

  test('without a food database, imports off in the app (FOOD_IMPORT=off): run the import on the server', async () => {
    startTestApi({ envCountry: 'AT' })
    render(<FoodDatabaseCard />)
    expect(
      await screen.findByText(
        'There is no food database yet, so the search finds only your own foods. The food import is run on the server, not from the app: run it for Austria.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Build now|Rebuild now/ })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Food country' })).toHaveValue('AT')
  })

  test('imports off: picking another country saves it at once; the database then is for the wrong one', async () => {
    const api = startTestApi({ dbPath: britishDb, envCountry: 'GB' })
    render(<FoodDatabaseCard />)
    expect(await screen.findByText('Open Food Facts: 1 product')).toBeInTheDocument()
    expect(screen.getByText('USDA FoodData Central: 27 generic foods')).toBeInTheDocument()
    expect(screen.queryByText(/^BLS/)).not.toBeInTheDocument()
    const picker = screen.getByRole('combobox', { name: 'Food country' })
    // listed by name without "the": United Kingdom under U
    const options = within(picker)
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options.indexOf('United Kingdom')).toBeGreaterThan(options.indexOf('Switzerland'))

    await userEvent.selectOptions(picker, 'FR')
    expect(
      await screen.findByText(
        'The food database is for the United Kingdom; it needs rebuilding for France. The food import is run on the server, not from the app: run it for France.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Saved.')
    expect((await api.get('/api/foods/country')).body).toMatchObject({ code: 'FR', from: 'stored' })
  })
})

test('the food country and its import are the instance’s: a member sees them, only an admin changes them', async () => {
  resetAccount()
  const importRunner = { start: () => ({ started: true }), status: () => ({ state: 'idle', mode: 'manual' }) } as unknown as FoodImportRunner
  await startAccountsTestApi({ ann: 'anns password', bea: 'beas password' }, {}, { importRunner })
  await startAccount()
  await signIn('bea', 'beas password')
  const { unmount } = render(<FoodDatabaseCard />)
  expect(await screen.findByLabelText('Food country')).toBeDisabled()
  expect(screen.getByText('An admin chooses the food country and starts its import: they are the same for everyone here.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Build now|Rebuild now/ })).not.toBeInTheDocument()
  unmount()

  await signIn('ann', 'anns password')
  render(<FoodDatabaseCard />)
  expect(await screen.findByRole('button', { name: /Build now|Rebuild now/ })).toBeInTheDocument()
  expect(screen.getByLabelText('Food country')).toBeEnabled()
  expect(screen.queryByText(/An admin chooses the food country/)).not.toBeInTheDocument()
})
