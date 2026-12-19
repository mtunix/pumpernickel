// The food import from the app: More → Data → Food database (a confirmed country change starts it, progress while it
// runs, a failure with Retry, Rebuild now) and the setup's food step. The server's runner has a fake child here.
import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foodCountry } from '../../server/food-data/countries.ts'
import { fakeImports } from '../../server/food-data/fake-import.ts'
import { createFoodImportRunner } from '../../server/food-data/import-runner.ts'
import { FoodDatabaseCard } from './FoodDatabaseCard.tsx'
import { WelcomePage } from '../setup/WelcomePage.tsx'
import { buildTestFoodsDb } from '../testing/test-foods.ts'
import { startTestApi } from '../testing/test-api.ts'
import { settleRequests } from '../testing/test-requests.ts'

let germanDb: string
let britishDb: string
beforeAll(async () => {
  germanDb = await buildTestFoodsDb()
  britishDb = await buildTestFoodsDb('GB')
})

afterEach(() => vi.useRealTimers())

/** The test API with an import runner on a fresh directory; foodsDb: a foods.db to start with (none by default). */
function importApi(options: { foodsDb?: string; envCountry?: string } = {}) {
  const out = join(mkdtempSync(join(tmpdir(), 'food-import-')), 'foods.db')
  if (options.foodsDb) copyFileSync(options.foodsDb, out)
  const fake = fakeImports()
  const runner = createFoodImportRunner({ out, launch: fake.launch, log: () => {} })
  const api = startTestApi({ dbPath: out, envCountry: options.envCountry, importRunner: runner })
  return { api, runner, fake }
}

/** The card's next poll (every 2 s while an import runs), and its answer. */
async function nextPoll() {
  await act(() => vi.advanceTimersByTimeAsync(2000))
  await act(settleRequests)
}
const pollFaster = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })

describe('More → Data: food database', () => {
  test('a new country is confirmed first; Switch saves it and rebuilds the database', async () => {
    const { api, fake } = importApi({ foodsDb: britishDb, envCountry: 'GB' })
    render(<FoodDatabaseCard />)
    expect(await screen.findByText('Open Food Facts: 1 product')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Rebuild now' })).toBeInTheDocument()
    const picker = screen.getByRole('combobox', { name: 'Food country' })

    await userEvent.selectOptions(picker, 'FR')
    const confirm = screen.getByRole('group', { name: 'Switch the food country' })
    expect(confirm).toHaveTextContent('Switch to France? The food database is rebuilt: about 10 minutes, downloads about 1.5 GB; your own foods stay.')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'Switch the food country' })).not.toBeInTheDocument()
    expect(picker).toHaveValue('GB')
    expect((await api.get('/api/foods/country')).body.code).toBe('GB')
    expect(fake.children).toHaveLength(0)

    await userEvent.selectOptions(picker, 'FR')
    await userEvent.click(screen.getByRole('button', { name: 'Switch' }))
    expect(await screen.findByText('Building the food database for France…')).toBeInTheDocument()
    expect((await api.get('/api/foods/country')).body).toMatchObject({ code: 'FR', from: 'stored' })
    expect(fake.last().job.country).toBe('FR')
    expect((await api.get('/api/foods/import')).body).toMatchObject({ state: 'running', trigger: 'country' })
    // the old database is for the old country: not used meanwhile
    expect(screen.getByText('The food database is for the United Kingdom; it needs rebuilding for France.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rebuild now' })).not.toBeInTheDocument()
  })

  test('progress while it runs, asked every 2 s; the new database when it is done', async () => {
    pollFaster()
    const { runner, fake } = importApi()
    runner.start('first-start', foodCountry('DE'))
    render(<FoodDatabaseCard />)
    const progress = await screen.findByRole('status', { name: 'Food import' })
    expect(progress).toHaveTextContent('Building the food database for Germany…')
    expect(progress).toHaveTextContent('Starting…')
    expect(screen.getByText('There is no food database yet, so the search finds only your own foods.')).toBeInTheDocument()

    fake.last().progress({ stage: 'off', bytes: 250, totalBytes: 1000, products: 40_000, kept: 1234 })
    await nextPoll()
    expect(progress).toHaveTextContent('Reading Open Food Facts: 25 %')
    expect(within(progress).getByRole('progressbar', { name: 'Open Food Facts read' })).toHaveAttribute('aria-valuenow', '25')
    expect(progress).toHaveTextContent('1,234 products kept of 40,000 read')

    fake.last().progress({ stage: 'index' })
    await nextPoll()
    expect(progress).toHaveTextContent('Building the search index…')
    expect(within(progress).queryByRole('progressbar')).not.toBeInTheDocument()

    fake.last().succeed(germanDb)
    await nextPoll()
    expect(await screen.findByText('BLS 4.0: 11 generic foods')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Food import' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rebuild now' })).toBeInTheDocument()
  })

  test('a failed import says why; Retry starts it again', async () => {
    const { runner, fake } = importApi({ foodsDb: germanDb })
    runner.start('schedule', foodCountry('DE'))
    fake.last().fail('Download of https://static.openfoodfacts.org/… failed: HTTP 503')
    render(<FoodDatabaseCard />)
    expect(await screen.findByText('Last import failed: Download of https://static.openfoodfacts.org/… failed: HTTP 503')).toBeInTheDocument()
    expect(screen.getByText('BLS 4.0: 11 generic foods')).toBeInTheDocument() // the old one is still in use
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('status', { name: 'Food import' })).toBeInTheDocument()
    expect(fake.children).toHaveLength(2)
    expect(screen.queryByText(/^Last import failed/)).not.toBeInTheDocument()
  })

  test('Rebuild now; Build now without a database', async () => {
    const { fake, api } = importApi({ foodsDb: germanDb })
    const { unmount } = render(<FoodDatabaseCard />)
    await userEvent.click(await screen.findByRole('button', { name: 'Rebuild now' }))
    expect(await screen.findByRole('status', { name: 'Food import' })).toBeInTheDocument()
    expect(fake.children).toHaveLength(1)
    expect((await api.get('/api/foods/import')).body).toMatchObject({ state: 'running', trigger: 'manual' })
    unmount()

    importApi()
    render(<FoodDatabaseCard />)
    expect(await screen.findByRole('button', { name: 'Build now' })).toBeInTheDocument()
  })

  test('one started elsewhere meanwhile (409): shows that one', async () => {
    const { runner, fake } = importApi({ foodsDb: germanDb })
    render(<FoodDatabaseCard />)
    const rebuild = await screen.findByRole('button', { name: 'Rebuild now' })
    runner.start('schedule', foodCountry('DE'))
    await userEvent.click(rebuild)
    expect(await screen.findByRole('status', { name: 'Food import' })).toBeInTheDocument()
    expect(fake.children).toHaveLength(1)
  })
})

test('the setup: the food step shows the import the server started, and the food data once it is there', async () => {
  pollFaster()
  const { runner, fake } = importApi()
  runner.start('first-start', foodCountry('DE'))
  render(<WelcomePage today="2026-12-16" />)
  const click = async (scope: HTMLElement, name: string | RegExp) => userEvent.click(within(scope).getByRole('button', { name }))
  await click(await screen.findByRole('region', { name: 'Welcome' }), /Get started/)
  const uses = await screen.findByRole('region', { name: 'What is it for?' })
  await userEvent.click(within(uses).getByRole('checkbox', { name: /^Training/ }))
  await click(uses, /Next/)
  await click(await screen.findByRole('region', { name: 'About you' }), 'Skip this step')

  const food = await screen.findByRole('region', { name: 'Food data' })
  expect(food).toHaveTextContent('No food data yet')
  expect(food).not.toHaveTextContent('README')
  const progress = await within(food).findByRole('status', { name: 'Food import' })
  expect(food).toHaveTextContent('You can go on: the import keeps running on the server')

  fake.last().progress({ stage: 'off', bytes: 600, totalBytes: 1000, products: 90_000, kept: 2000 })
  await nextPoll()
  expect(progress).toHaveTextContent('Reading Open Food Facts: 60 %')

  fake.last().succeed(germanDb)
  await nextPoll()
  expect(await within(food).findByText(/^The food data is there: 21 foods and products, imported/)).toBeInTheDocument()
  expect(within(food).queryByRole('status', { name: 'Food import' })).not.toBeInTheDocument()
})

test('the setup without the import running: Build now', async () => {
  const { fake } = importApi()
  render(<WelcomePage today="2026-12-16" />)
  await userEvent.click(await screen.findByRole('button', { name: /Get started/ }))
  await userEvent.click(screen.getByRole('checkbox', { name: /^Training/ }))
  await userEvent.click(screen.getByRole('button', { name: /Next/ }))
  await userEvent.click(await screen.findByRole('button', { name: 'Skip this step' }))
  const food = await screen.findByRole('region', { name: 'Food data' })
  await userEvent.click(await within(food).findByRole('button', { name: 'Build now' }))
  expect(await within(food).findByRole('status', { name: 'Food import' })).toBeInTheDocument()
  expect(fake.children).toHaveLength(1)
})
