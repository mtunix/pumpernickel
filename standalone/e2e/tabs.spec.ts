// The app in two tabs (standalone/tabs.ts), in real browsers: their locks, channels and files.
import { expect, food, skipSetup, test, typeFood } from './browsers.ts'
import { stoppingWorkers } from './stopping.ts'

test('two tabs: both work, and what one does as the tab with the database closes is kept', async ({ page: first, context }) => {
  await first.goto('./')
  await skipSetup(first)
  const second = await context.newPage()
  await second.goto('./')
  await (await typeFood(second, 'Soup')).add()
  await expect(food(second, 'Soup')).toBeVisible()
  await first.reload() // (the second tab has the database now, or the first one again)
  await expect(food(first, 'Soup')).toBeVisible()

  const bread = await typeFood(second, 'Bread')
  await Promise.all([bread.add(), first.close()])
  await expect(food(second, 'Bread')).toBeVisible()
  await (await typeFood(second, 'Cheese')).add()
  await expect(food(second, 'Cheese')).toBeVisible()

  const third = await context.newPage()
  await third.goto('./')
  const last = await typeFood(second, 'Apple')
  await last.add()
  await second.close() // before any answer
  await expect(food(third, 'Cheese')).toBeVisible()
  await third.reload() // (it shows what it read before)
  await expect(food(third, 'Apple')).toBeVisible()
  for (const name of ['Soup', 'Bread']) await expect(food(third, name)).toHaveCount(1)
})

test('a tab in the background whose worker stands still: the one in front takes the database from it', async ({ page: first, context }) => {
  const stopAt = await stoppingWorkers(context)
  await first.goto('./')
  await skipSetup(first)
  const second = await context.newPage()
  await second.goto('./')
  await (await typeFood(second, 'Soup')).add()
  await expect(food(second, 'Soup')).toBeVisible()
  // (Playwright shows every tab as the one in front, and stops none: background.firefox.spec.ts has a browser that does.)
  await first.evaluate(() => Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }))
  const stopped = await stopAt(first, 1)
  await (await typeFood(second, 'Bread')).add()
  await stopped()
  await expect(food(second, 'Bread')).toHaveCount(1)
  await (await typeFood(second, 'Cheese')).add()
  await second.reload()
  for (const name of ['Soup', 'Bread', 'Cheese']) await expect(food(second, name)).toHaveCount(1)
})

test('two versions: the newer one gets the database, the older one asks to be loaded anew', async ({ page: older, context }) => {
  await older.goto('/older/')
  await skipSetup(older)
  await (await typeFood(older, 'Soup')).add()
  await expect(food(older, 'Soup')).toBeVisible()
  const newer = await context.newPage()
  await newer.goto('/pumpernickel/')
  await expect(food(newer, 'Soup')).toBeVisible()
  await expect(older.getByRole('region', { name: 'Pumpernickel was updated' })).toBeVisible()
})
