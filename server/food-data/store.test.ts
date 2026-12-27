import { defaultFoodsDbPath } from './store.ts'

afterEach(() => vi.unstubAllEnvs())

test('foods.db lies beside the training database; an empty DB_PATH or FOODS_DB_PATH counts as unset', () => {
  vi.stubEnv('FOODS_DB_PATH', '')
  vi.stubEnv('DB_PATH', '')
  expect(defaultFoodsDbPath()).toBe('data/foods.db')
  vi.stubEnv('DB_PATH', '/srv/training.db')
  expect(defaultFoodsDbPath()).toBe('/srv/foods.db')
  vi.stubEnv('FOODS_DB_PATH', '/big/foods.db')
  expect(defaultFoodsDbPath()).toBe('/big/foods.db')
})
