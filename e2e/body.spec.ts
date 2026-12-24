// Body (docs/reference/body-and-energy.md, "Body & energy"): a weigh-in on Today and in History's list, a waist
// measurement, and a goal weight in Profile & targets that Today then counts down to.
import { expect, test } from '@playwright/test'
import { day, shortDate } from './app.ts'

test('weigh in, measure the waist and set a goal weight', async ({ page }) => {
  // Yesterday's weigh-in, from Today on that day.
  const yesterday = day(-1)
  await page.goto(`/?date=${yesterday}`)
  await page.getByRole('textbox', { name: 'Weigh-in (kg)' }).fill('64.9')
  await page.getByRole('button', { name: 'Weigh in' }).click()
  await expect(page.getByRole('button', { name: 'Update' })).toBeVisible()

  await page.goto('/history')
  const weighIns = page.getByRole('table', { name: 'Weigh-ins' })
  await expect(weighIns.getByRole('row', { name: new RegExp(`^${shortDate(yesterday)} 64\\.9 kg`) })).toBeVisible()
  await expect(weighIns.getByRole('row', { name: new RegExp(`^${shortDate(day())} 64\\.5 kg`) })).toBeVisible()

  // The waist, today.
  await page.goto('/')
  const waist = page.getByRole('group', { name: 'Waist' })
  await waist.getByRole('button', { name: 'Measure waist' }).click()
  await waist.getByRole('textbox', { name: 'Waist (cm)' }).fill('78')
  await waist.getByRole('textbox', { name: 'Neck (cm)' }).fill('32.5')
  await waist.getByRole('button', { name: 'Save' }).click()
  // Weighed in and measured, the card folds to one line: the 7-day average of 64.9 and 64.5 kg, today's weigh-in, the
  // waist. Saved: a reload shows the same.
  const summary = page.getByRole('button', { name: 'Weight summary' })
  await expect(summary).toHaveText(/^64\.7 kg ?✓ weighed in 64\.5 kg · waist 78 cm$/)
  await page.reload()
  await expect(summary).toHaveText(/^64\.7 kg ?✓ weighed in 64\.5 kg · waist 78 cm$/)

  // A goal weight, from today.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /^Profile & targets/ }).click()
  await expect(page).toHaveURL('/more/profile')
  await page.getByRole('textbox', { name: 'Goal weight (kg)' }).fill('62')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved. Applies from' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Today' }).click()
  // Unfolded: the goal, 2.7 kg below the 7-day average, and the waist with the neck.
  await page.getByRole('button', { name: 'Show weight' }).click()
  await expect(page.getByText('Goal 62.0 kg: 2.7 kg to go.')).toBeVisible()
  await expect(waist).toContainText('Waist 78 cm')
  await expect(waist).toContainText('Neck 32.5 cm')
})
