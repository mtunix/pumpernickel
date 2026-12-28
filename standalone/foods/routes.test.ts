// The food packs through the app without a server (routes.ts, app.ts): the country suggested at the first start, its
// foods, and each answer the state of things.
import { openStandalone } from '../testing/open.ts'
import { samplePacks, testTools } from '../testing/food-packs.ts'
import { suggestedCountry } from './browser.ts'
import { FoodPacks } from './packs.ts'

test('from the first start to the products and back, and another country', async () => {
  const { out, manifest, remove } = await samplePacks()
  onTestFinished(remove)
  const { tools } = await testTools(out, manifest)
  const { app } = await openStandalone({ foodPacks: new FoodPacks(tools), suggestedCountry: 'GB' })
  const ask = async (method: string, url: string, body?: unknown) => {
    const answer = await app.answer({
      method,
      url,
      headers: { 'content-type': 'application/json', 'accept-language': 'en-GB' },
      body: body && JSON.stringify(body),
    } as never)
    expect(answer.status, `${method} ${url}: ${answer.body}`).toBeLessThan(300)
    return JSON.parse(answer.body as string)
  }
  const idle = () => vi.waitFor(async () => expect((await ask('GET', '/api/foods/packs')).running).toBeNull(), { timeout: 5000 })

  await app.housekeeping()
  await idle()
  expect(await ask('GET', '/api/foods/packs')).toMatchObject({ country: { code: 'GB', generic: 'usda' }, generic: { source: 'usda' }, products: null })
  expect(await ask('POST', '/api/foods/packs', {})).toMatchObject({ running: { what: 'products' } })
  await idle()
  expect(await ask('GET', '/api/foods/packs')).toMatchObject({ products: { foods: 1 } })
  expect(await ask('POST', '/api/foods/packs/stop', {})).toMatchObject({ running: null, products: { foods: 1 } }) // (nothing to stop)
  expect(await ask('DELETE', '/api/foods/packs')).toMatchObject({ running: { what: 'removal' } })
  await idle()

  await ask('PUT', '/api/foods/country', { code: 'DE' })
  await app.housekeeping() // (the suggestion was for the first start only)
  await idle()
  expect(await ask('GET', '/api/foods/packs')).toMatchObject({ country: { code: 'DE' }, generic: { source: 'bls' }, products: null })
  expect((await ask('GET', '/api/foods/search?q=apfel')).generic).not.toEqual([])
})

test.each([
  [['en-GB', 'de'], 'GB'],
  [['de'], 'DE'],
  [['fr-CA'], 'CA'],
  [['ko', 'x', 'pt-BR'], 'BR'], // the first that has foods
  [['ko-KR', 'ko'], 'US'], // none that has foods: those of the app's language, English but for German
  [['de-LI'], 'DE'],
  [[], 'US'],
])('the languages %j suggest %s', (languages, country) => expect(suggestedCountry(languages)).toBe(country))
