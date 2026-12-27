// The alcohol of copied foods and of recipes with them, for the kcal check (kcalMismatch, whose rule
// food-data/foods.test.ts tests): kept when a reference food is copied, and filled in at the start for copies from
// before it was (alcohol.ts).
import request from 'supertest'
import type { EntityManager } from '@mikro-orm/core'
import { firstUserEm, appWithoutLogin, describeDatabases, testApp, testDatabases } from '../testing/test-databases.ts'
import { send } from '../testing/requests.ts'
import { fillAlcohol } from './alcohol.ts'
import { Food } from './entities.ts'

/** Red wine of 12.5 % vol from the live Open Food Facts API: 9.86 g of alcohol, 69 of its 83 kcal. */
const wine = {
  status: 1,
  product: {
    code: '9001',
    product_name: 'Rotwein',
    nutriments: { 'energy-kcal_100g': 83, proteins_100g: 0.1, carbohydrates_100g: 2.6, fat_100g: 0, alcohol_100g: 12.5 },
    product_quantity: 750,
    product_quantity_unit: 'ml',
    countries_tags: ['en:germany'],
  },
}
const fetch = (async () => new Response(JSON.stringify(wine), { status: 200 })) as unknown as typeof globalThis.fetch

type App = Awaited<ReturnType<typeof testApp>>['app']

/** Wine logged (food 1), and a sauce of 100 of it and 100 g of stock (foods 2 and 3). */
async function seed(app: App) {
  await send(app, 'post', '/api/days/2026-12-26/diary', { meal: 'dinner', refId: 'off:9001', amount: 200 })
  await send(app, 'post', '/api/your-foods', { name: 'Fond', unit: 'g', nutrients: { kcal: 5, protein: 1, carbs: 0.2, fat: 0 } })
  const ingredients = [
    { foodId: 1, amount: 100 },
    { foodId: 2, amount: 100 },
  ]
  await send(app, 'post', '/api/recipes', { name: 'Sauce', ingredients })
}

const checkOf = async (app: App, id: number) => {
  const { alcohol, kcalMismatch } = (await request(app).get(`/api/your-foods/${id}`).expect(200)).body
  return { alcohol, kcalMismatch }
}
const [wineOk, sauceOk] = [
  { alcohol: 9.86, kcalMismatch: false },
  { alcohol: 4.93, kcalMismatch: false },
]

test('a copied wine keeps its alcohol, also once corrected, and a recipe has its share: their kcal fit', async () => {
  const { app } = await testApp({ fetch })
  await seed(app)
  expect(await checkOf(app, 1)).toEqual(wineOk)
  expect(await checkOf(app, 3)).toEqual(sauceOk)
  await send(app, 'put', '/api/your-foods/1', { name: 'Hauswein' })
  expect(await checkOf(app, 1)).toEqual(wineOk)
  await send(app, 'put', '/api/your-foods/1', { nutrients: { kcal: 183, protein: 0.1, carbs: 2.6, fat: 0 } })
  expect(await checkOf(app, 1)).toEqual({ alcohol: 9.86, kcalMismatch: true }) // a typo is still found
})

describeDatabases(testDatabases)('on $name', (database) => {
  test('copies from before get it at the start, their recipes too; your values stay, and what nobody knows stays unknown', async () => {
    const { orm } = await database.open()
    const app = appWithoutLogin(orm, { fetch })
    await seed(app)
    await send(app, 'put', '/api/your-foods/1', { name: 'Hauswein', nutrients: { kcal: 85, protein: 0.1, carbs: 2.6, fat: 0 } })
    const em: EntityManager = await firstUserEm(orm)
    await em.nativeUpdate(Food, { id: [1, 3] }, { alcohol: null })
    expect((await checkOf(app, 1)).kcalMismatch).toBe(true)

    await fillAlcohol(orm, () => null) // not in foods.db
    expect(await checkOf(app, 1)).toEqual({ alcohol: null, kcalMismatch: true })

    const asked: string[] = []
    const alcoholOf = (refId: string) => {
      asked.push(refId)
      return 9.86
    }
    await fillAlcohol(orm, alcoholOf)
    await fillAlcohol(orm, alcoholOf) // the next start has nothing to look up
    expect(asked).toEqual(['off:9001'])
    expect(await checkOf(app, 1)).toEqual(wineOk)
    expect(await checkOf(app, 3)).toEqual(sauceOk)
    expect((await request(app).get('/api/your-foods/1').expect(200)).body).toMatchObject({ name: 'Hauswein', nutrients: { kcal: 85 } })
  })

  test('a copy corrected for the missing alcohol, its kcal typed in as carbs, stays as it is', async () => {
    const { orm } = await database.open()
    const app = appWithoutLogin(orm, { fetch })
    await seed(app)
    await (await firstUserEm(orm)).nativeUpdate(Food, { id: [1, 3] }, { alcohol: null })
    await send(app, 'put', '/api/your-foods/1', { nutrients: { kcal: 83, protein: 0.1, carbs: 20.6, fat: 0 } })
    await fillAlcohol(orm, () => 9.86)
    expect(await checkOf(app, 1)).toEqual({ alcohol: null, kcalMismatch: false })
  })
})
