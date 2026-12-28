// A person's first minutes with the app without a server (docs/reference/standalone.md): the setup, the country's foods
// downloaded, a set and a food logged, one of those foods found, their file saved; then everything is still there after
// a reload.
import { expect, test } from './browsers.ts'
import { readFile } from 'node:fs/promises'

test('set the app up, log a set and a food, and find them again', async ({ page, baseURL }) => {
  const faults: string[] = []
  // (SQLite prints each try at opening files that the worker before the reload still held: open.ts tries again.)
  const heldForNow = /NoModificationAllowedError: Failed to execute 'createSyncAccessHandle'/
  const unknownToWebKit = /^Viewport argument key "interactive-widget" not recognized/
  page.on('pageerror', (error) => faults.push(String(error)))
  page.on('console', (message) => {
    const text = message.text()
    if (message.type() === 'error' && !heldForNow.test(text) && !unknownToWebKit.test(text)) faults.push(text)
  })
  const asked: string[] = []
  page.on('request', (request) => void (new URL(request.url()).pathname.includes('/api/') && asked.push(request.url())))

  await page.goto('./')
  await expect(page).toHaveURL('./welcome')
  await page.getByRole('radio', { name: 'English (UK)' }).click()
  await page.getByRole('button', { name: 'Get started' }).click()
  await page.getByRole('radio', { name: /^Metric/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('radio', { name: 'Female' }).click()
  await page.getByLabel('Birth date').fill('1990-05-01')
  await page.getByLabel('Height (cm)').fill('168')
  await page.getByLabel('Weight today (kg)').fill('64.5')
  await page.getByRole('radio', { name: /^On your feet a fair bit/ }).click()
  await page.getByRole('radio', { name: 'Keep' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('region', { name: 'Your target' })).toContainText('kcal')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('radio', { name: /^Full body/ }).click()
  await page.getByRole('button', { name: 'Next: your days' }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  await expect(page.getByText(/^Full body: 16 exercises/)).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  // The country's generic foods come by themselves, its products when asked for (a database filled in a worker of its own).
  await expect(page.getByText(/^27 foods without a brand, from USDA/)).toBeVisible()
  await page.getByRole('button', { name: /^Download/ }).click()
  await expect(page.getByText(/^1 products? from Open Food Facts, as of/)).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Log your first meal' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible() // (for the meal of the hour)
  await expect(page).toHaveURL('./')
  await page.keyboard.press('Escape')

  // (Styled: Tailwind finds the client's classes from this build's root too.)
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCSS('position', 'fixed')

  // A food
  const lunch = page.getByRole('region', { name: 'Lunch' })
  await lunch.getByRole('button', { name: 'Add to Lunch' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Quick add' }).click()
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Lentil soup')
  await sheet.getByRole('textbox', { name: 'kcal' }).fill('380')
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(lunch.getByRole('button', { name: /^Lentil soup.*380 kcal/ })).toBeVisible()
  await lunch.getByRole('button', { name: 'Add to Lunch' }).click()
  await sheet.getByRole('searchbox').fill('apple raw')
  await expect(sheet.getByRole('region', { name: 'Generic (USDA)' }).getByRole('button').first()).toContainText('Apples, raw, with skin')
  await page.keyboard.press('Escape')

  // A set, on a Monday: a day of the plan just made
  const monday = await page.evaluate(() => {
    const date = new Date()
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
    return date.toLocaleDateString('sv-SE')
  })
  await page.goto(`./training?date=${monday}`)
  const squat = page.getByRole('listitem', { name: 'Back squat' })
  await squat.getByLabel('Reps of next set').fill('8')
  await squat.getByLabel('kg of next set').fill('60')
  await squat.getByRole('button', { name: 'Log set 1 · 8 × 60 kg' }).click()
  await expect(squat.getByRole('button', { name: 'Log set 2 · 8 × 60 kg' })).toBeVisible()

  // Still there: the page loaded anew right after, with a new worker on the same files (standalone/unanswered.ts)
  await page.reload()
  await expect(squat.getByRole('button', { name: 'Log set 2 · 8 × 60 kg' })).toBeVisible()
  await page.goto('./')
  await expect(lunch.getByRole('button', { name: /^Lentil soup.*380 kcal/ })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('64.5')

  await page.goto('./more/data')
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'All data (JSON)' }).click()
  const file = await downloading
  expect(file.suggestedFilename()).toMatch(/^training-\d{4}-\d{2}-\d{2}\.json$/)
  expect(JSON.parse(await readFile((await file.path())!, 'utf8')).diary_entries).toContainEqual(expect.objectContaining({ name: 'Lentil soup', kcal: 380 }))

  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(baseURL)
  expect(asked).toEqual([]) // no request to an API left the page
  expect(faults).toEqual([])
})
