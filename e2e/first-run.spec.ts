// First run (docs/reference/first-run.md, "First run", and docs/reference/accounts.md, "The first admin"): a fresh
// instance, the setup link from the log, the admin's account, then the setup: language, what it is for and the units,
// the profile with the first weigh-in, a starter plan, the food data's state, and Today. The journeys after it use the
// browser signed in here (admin.json).
import { expect, test } from '@playwright/test'
import { admin, adminState, day, setupLink } from './app.ts'

test('the admin claims a fresh instance and walks the setup', async ({ page }) => {
  await page.goto(await setupLink())
  await expect(page.getByRole('heading', { name: 'Set up the admin' })).toBeVisible()
  await page.getByLabel('Username').fill(admin.username)
  await page.getByLabel('Name to show').fill(admin.displayName)
  await page.getByLabel('New password', { exact: true }).fill(admin.password)
  await page.getByLabel('New password again').fill(admin.password)
  await page.getByRole('button', { name: 'Set up and sign in' }).click()

  // Signed in, the app opens its own first run.
  await expect(page).toHaveURL('/welcome')
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible()
  await page.getByRole('radio', { name: 'English (UK)' }).click()
  await page.getByRole('button', { name: 'Get started' }).click()

  await expect(page.getByRole('heading', { name: 'What is it for?' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /^Training/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /^Nutrition/ })).toBeChecked()
  await page.getByRole('radio', { name: /^Metric/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()

  // 36 years old (born a few months over 36 years ago): Mifflin-St Jeor for a woman of 64.5 kg and 168 cm,
  // 10 × 64.5 + 6.25 × 168 − 5 × 36 − 161 = 1,354 kcal, × PAL 1.6 (on your feet) = 2,166 kcal a day, kept as it is.
  const born = new Date(`${day()}T12:00:00Z`)
  born.setUTCFullYear(born.getUTCFullYear() - 36)
  born.setUTCMonth(born.getUTCMonth() - 3)
  await expect(page.getByRole('heading', { name: 'About you' })).toBeVisible()
  await page.getByRole('radio', { name: 'Female' }).click()
  await page.getByLabel('Birth date').fill(born.toISOString().slice(0, 10))
  await page.getByLabel('Height (cm)').fill('168')
  await page.getByLabel('Weight today (kg)').fill('64.5')
  await page.getByRole('radio', { name: /^On your feet a fair bit/ }).click()
  await page.getByRole('radio', { name: 'Keep' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('region', { name: 'Your target' })).toContainText('2,166 kcal')
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(page.getByRole('heading', { name: 'Your training' })).toBeVisible()
  await page.getByRole('radio', { name: /^Full body/ }).click()
  await expect(page.getByRole('list', { name: 'Full body week' })).toContainText('Back squat, Bench press, Barbell row, Lateral raise, Plank')
  await page.getByRole('button', { name: 'Next: your days' }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  await expect(page.getByText('Full body: 16 exercises and 16 plan entries added, with 12 muscle groups.')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()

  // The instance's step: no food import here (FOOD_IMPORT=off), so no food data yet.
  await expect(page.getByRole('heading', { name: 'Food data' })).toBeVisible()
  await expect(page.getByText(/^No food data yet/)).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(page.getByRole('heading', { name: 'All set' })).toBeVisible()
  await page.getByRole('button', { name: 'Log your first meal' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible() // (for the meal of the hour)
  await expect(page).toHaveURL('/')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('64.5')

  // Done: a new start opens Today, not the setup.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await expect(page).toHaveURL('/')
  await page.context().storageState({ path: adminState })
})
