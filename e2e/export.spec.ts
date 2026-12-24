// Export (docs/reference/database.md, "Database" and More → Data): a meal logged, then the downloads of More → Data
// hold it. Two days ago, a day the other journeys log no food on.
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { day } from './app.ts'

/** Taps a download link of More → Data and reads the file the browser saved. */
async function download(page: Page, link: string) {
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: link }).click()
  const file = await downloading
  return { name: file.suggestedFilename(), text: await readFile((await file.path())!, 'utf8') }
}

test('download your data with what you logged in it', async ({ page }) => {
  const date = day(-2)
  await page.goto(`/?date=${date}`)
  const dinner = page.getByRole('region', { name: 'Dinner' })
  await dinner.getByRole('button', { name: 'Add to Dinner' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Quick add' }).click()
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Lentil soup')
  await sheet.getByRole('textbox', { name: 'kcal' }).fill('380')
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dinner.getByRole('button', { name: /^Lentil soup/ })).toBeVisible()

  await page.goto('/more')
  await page.getByRole('button', { name: /^Data/ }).click()
  await expect(page).toHaveURL('/more/data')

  const json = await download(page, 'All data (JSON)')
  expect(json.name).toMatch(/^training-\d{4}-\d{2}-\d{2}\.json$/)
  const data = JSON.parse(json.text) as Record<string, Record<string, unknown>[]>
  expect(data.diary_entries).toContainEqual(expect.objectContaining({ date, name: 'Lentil soup', kcal: 380 }))
  expect(data.profile).toContainEqual(expect.objectContaining({ height_cm: 168 }))

  const diary = await download(page, 'Food diary (CSV)')
  expect(diary.name).toMatch(/^training-diary-\d{4}-\d{2}-\d{2}\.csv$/)
  expect(diary.text.split('\n')).toContainEqual(expect.stringMatching(new RegExp(`^${date},Dinner,Lentil soup,.*,380,`)))
})
