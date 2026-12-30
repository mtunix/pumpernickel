// Offline (docs/reference/offline.md, "Offline"): with the service worker in charge, the app opens without a connection
// from what it saved, a meal logged then waits in the queue (IndexedDB), and goes to the server once the connection is
// back. On yesterday, a day the other journeys log no food on.
import { expect, test } from '@playwright/test'
import { day } from './app.ts'

test('log food offline and see it synced once back online', async ({ page, context, browserName }) => {
  const yesterday = day(-1)
  await page.goto(`/?date=${yesterday}`)
  // The worker installs with the app shell cached; once it controls the page (a second load), the answers are saved.
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  const snacks = page.getByRole('region', { name: 'Snacks' })
  await expect(snacks).toContainText('0 kcal')

  await context.setOffline(true)
  await page.reload()
  // (Playwright's Firefox cuts off the page but never its service worker, which goes on getting the server's answers:
  // whether the page counts as offline there depends on which answer comes last.)
  if (browserName !== 'firefox') await expect(page.getByText('Offline — showing saved data')).toBeVisible()
  await expect(snacks).toContainText('0 kcal')

  await snacks.getByRole('button', { name: 'Add to Snacks' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Quick add' }).click()
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Station pretzel')
  await sheet.getByRole('textbox', { name: 'kcal' }).fill('340')
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(sheet).toBeHidden()
  await expect(snacks.getByRole('button', { name: /^Station pretzel/ })).toBeVisible()
  await expect(snacks).toContainText('340 kcal')
  await expect(page.getByText('1 change waiting to sync')).toBeVisible()

  // Back online: the queue goes out by itself. (In Playwright's Firefox a page loaded offline gets no
  // `online` event from setOffline: there the app finds out by trying again, every 30 s.)
  await context.setOffline(false)
  await expect(page.getByText(/waiting to sync/)).toBeHidden({ timeout: browserName === 'firefox' ? 40_000 : undefined })
  await expect(page.getByText('Offline — showing saved data')).toBeHidden()

  // From the server now: the entry is there after a new start.
  await page.reload()
  await expect(snacks.getByRole('button', { name: /^Station pretzel/ })).toBeVisible()
  await expect(snacks).toContainText('340 kcal')
})
