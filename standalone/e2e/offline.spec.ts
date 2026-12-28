// Without a connection, once the app was open: the service worker has every file, and nothing says offline.
import { expect, food, skipSetup, test, typeFood } from './browsers.ts'

test('an address inside the app opens on a host of plain files, and without a connection everything goes on', async ({ page, context }) => {
  await page.goto('./more/settings') // no such file: the host's 404.html
  await skipSetup(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
  await context.setOffline(true)
  await page.goto('./more/about')
  await expect(page.getByRole('link', { name: 'Source code' })).toBeVisible()
  await page.goto('./')
  await (await typeFood(page, 'Soup')).add()
  await expect(food(page, 'Soup')).toBeVisible()
  await page.reload()
  await expect(food(page, 'Soup')).toBeVisible()
  await expect(page.getByText(/offline/i)).toHaveCount(0)
})
