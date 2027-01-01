import { api } from '../common/api.ts'
import { forgetKept } from '../common/person.ts'
import type { Combo, FoodSearch, Suggestions, YourFood } from '../diary/diary-types.ts'
import { startTestApi } from '../testing/test-api.ts'
import { offlineAnswer, refreshOfflineData, searchFoods } from './local-data.ts'
import { resetQueue } from './queue.ts'

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

beforeEach(async () => {
  await resetQueue()
  forgetKept()
})

async function seed() {
  const server = startTestApi()
  const food = (name: string, extra = {}) => server.post('/api/your-foods').send({ name, unit: 'g', nutrients: { kcal: 100 }, ...extra })
  const { body: muesli } = await food('Müsli Schoko', { brand: 'Kölln', barcodes: ['4000540000108'] })
  await food('Hafer Flocken')
  await food('Straße Brot')
  const { body: skyr } = await food('Skyr natur', { favourite: true })
  await server.post(`/api/days/2026-11-09/diary`).send({ meal: 'breakfast', foodId: muesli.foodId, amount: 60 })
  await server.post('/api/combos').send({ name: 'Frühstück', items: [{ foodId: skyr.foodId, amount: 200 }] })
  return server
}

test('your foods are searched on the phone with the same folding as the server', async () => {
  await seed()
  await refreshOfflineData(api.get)
  vi.stubGlobal('fetch', noNetwork)
  const names = async (q: string) => ((await offlineAnswer(`/api/foods/search?q=${encodeURIComponent(q)}`)) as FoodSearch).yours.map((f) => f.name)
  expect(await names('müsli')).toEqual(['Müsli Schoko'])
  expect(await names('muesli')).toEqual(['Müsli Schoko'])
  expect(await names('musli')).toEqual(['Müsli Schoko'])
  expect(await names('kolln')).toEqual(['Müsli Schoko']) // brand
  expect(await names('haferflocken')).toEqual(['Hafer Flocken'])
  expect(await names('strasse')).toEqual(['Straße Brot'])
  expect(await names('br')).toEqual(['Straße Brot']) // short words start a word
  expect(await offlineAnswer('/api/foods/search?q=skyr')).toMatchObject({ generic: [], products: [], offline: true })
})

test('offline, api.get answers searches, combos and suggestions from the saved data', async () => {
  await seed()
  // loaded online once (the add sheet does this), then offline
  const online = await api.get<Suggestions>('/api/diary/suggestions?meal=breakfast&date=2026-11-10')
  await api.get('/api/your-foods')
  await api.get('/api/combos')
  vi.stubGlobal('fetch', noNetwork)
  expect(await api.get('/api/diary/suggestions?meal=breakfast&date=2026-11-10')).toEqual(online)
  expect((await api.get<FoodSearch>('/api/foods/search?q=sky')).yours.map((f) => f.name)).toEqual(['Skyr natur'])
  expect((await api.get<Combo[]>('/api/combos?q=skyr')).map((c) => c.name)).toEqual(['Frühstück'])
  expect((await api.get<Combo[]>('/api/combos?q=fruhstuck')).map((c) => c.name)).toEqual(['Frühstück'])
  // More → Foods → Combos, Archived: never loaded, so it says so instead of showing the ones in use
  await expect(api.get('/api/combos?archived=1')).rejects.toThrow("No connection, and this wasn't loaded before.")
  // a meal whose suggestions were never loaded: favourites and recently logged foods
  const lunch = await api.get<Suggestions>('/api/diary/suggestions?meal=lunch&date=2026-11-10')
  expect(lunch.favourites.map((f) => f.name)).toEqual(['Skyr natur'])
  expect(lunch.recent.map((f) => f.name)).toEqual(['Müsli Schoko'])
})

test('offline, suggestions saved before a portion changed offer its weight now', async () => {
  const server = startTestApi()
  const slices = (amount: number) => ({ portions: [{ name: 'Slice', amount }] })
  for (const name of ['Bread', 'Cheese'])
    await server
      .post('/api/your-foods')
      .send({ name, unit: 'g', nutrients: { kcal: 200 }, ...slices(40) })
      .expect(201)
  for (let day = 1; day <= 4; day++)
    for (const foodId of [1, 2])
      await server.post(`/api/days/2026-11-0${day}/diary`).send({ meal: 'breakfast', foodId, portionName: 'Slice', portionCount: 2 }).expect(201)
  const url = '/api/diary/suggestions?meal=breakfast&date=2026-11-05'
  await api.get(url)
  await server
    .put('/api/your-foods/1')
    .send({ nutrients: { kcal: 250 }, ...slices(50) })
    .expect(200)
  await new Promise((resolve) => setTimeout(resolve, 2)) // (the foods come later than the suggestions)
  await refreshOfflineData(api.get)

  vi.stubGlobal('fetch', noNetwork)
  const { recent, usual } = await api.get<Suggestions>(url)
  const offered = { amount: 100, portionName: 'Slice', portionCount: 2 } // 2 × 50 g
  expect(recent.find((food) => food.foodId === 1)).toMatchObject({ last: offered, steady: true, nutrients: { kcal: 250 } })
  expect(usual![0]).toMatchObject({ food: { foodId: 1, nutrients: { kcal: 250 } }, amount: offered })
  expect(usual![1]).toMatchObject({ food: { foodId: 2 }, amount: { amount: 80 } })
})

test('most used first, archived foods left out', () => {
  const food = (name: string, uses: number, archived = false) => ({ name, brand: null, uses, lastUsed: null, archived }) as unknown as YourFood
  expect(searchFoods([food('Apfel roh', 1), food('Apfelmus', 5), food('Apfelsaft', 9, true)], 'apfel').map((f) => f.name)).toEqual(['Apfelmus', 'Apfel roh'])
})
