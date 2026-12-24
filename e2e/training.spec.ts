// Training (docs/reference/how-it-counts.md, "How it counts", and docs/reference/screens.md, "Screens"): the day's
// exercises from the starter plan, sets logged one after another, how hard it was, and the day in History. On this
// week's Monday, a Full body A day whatever today is.
import { expect, test } from '@playwright/test'
import { shortDate, thisWeeks } from './app.ts'

test('log the sets of a training day and see it in History', async ({ page }) => {
  const monday = thisWeeks(0)
  await page.goto(`/training?date=${monday}`)
  await expect(page.getByRole('heading', { name: shortDate(monday), level: 2 })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: '0 of 5 done' })).toBeVisible()

  const squat = page.getByRole('listitem', { name: 'Back squat' })
  await expect(squat.getByRole('heading', { name: 'Up next' })).toBeVisible()
  await squat.getByLabel('Reps of next set').fill('8')
  await squat.getByLabel('kg of next set').fill('60')
  await squat.getByRole('button', { name: 'Log set 1 · 8 × 60 kg' }).click()
  // The next set starts as the one before it.
  await squat.getByRole('button', { name: 'Log set 2 · 8 × 60 kg' }).click()
  await squat.getByLabel('Reps of next set').fill('7')
  await squat.getByRole('button', { name: 'Log set 3 · 7 × 60 kg' }).click()
  await expect(squat.getByRole('heading', { name: 'Just done' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: '1 of 5 done' })).toBeVisible()

  await page.getByRole('button', { name: 'RPE 7' }).click()
  await page.getByRole('textbox', { name: 'Note for the day' }).fill('Squats felt solid')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'History' }).click()

  await expect(page).toHaveURL('/history')
  await expect(page.getByRole('cell', { name: `${shortDate(monday)}: 3 sets, RPE 7` })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Personal records' }).getByRole('listitem', { name: 'Back squat' })).toContainText('8 × 60 kg')

  // Back on the day after a reload: the sets and the note were saved on the server.
  await page.goto(`/training?date=${monday}`)
  await expect(page.getByRole('progressbar', { name: '1 of 5 done' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Note for the day' })).toHaveValue('Squats felt solid')
})
