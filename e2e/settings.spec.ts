// Settings (docs/reference/screens.md, "Screens": Language & format, Units): German and imperial units, which the whole
// app shows at once and after a new start, then back to English (UK) and metric for the journeys after this one.
import { expect, test } from '@playwright/test'
import { day } from './app.ts'

test.afterEach(async ({ page }) => {
  // Also when the journey stopped half-way: the others read English and kilograms.
  const restored = await page.request.put('/api/settings', { data: { language: 'en-GB', units: 'metric' } })
  expect(restored.ok()).toBe(true)
})

test('switch to German and imperial units, then back', async ({ page }) => {
  await page.goto('/more')
  await page.getByRole('button', { name: /^Settings/ }).click()
  await page.getByRole('radiogroup', { name: 'Language & format' }).getByRole('radio', { name: 'Deutsch' }).click()
  // The German texts are a chunk of their own, loaded now.
  await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Hauptmenü' }).getByRole('button', { name: 'Verlauf' })).toBeVisible()
  // A setting shows as chosen once the server has it: only then may a new start read it back.
  const imperial = page.getByRole('radiogroup', { name: 'Einheiten' }).getByRole('radio', { name: /^Imperial/ })
  await imperial.click()
  await expect(imperial).toBeChecked()

  // A weigh-in typed in lb, with a decimal comma, on a day of its own (ten days ago, out of this week's average).
  await page.getByRole('navigation', { name: 'Hauptmenü' }).getByRole('button', { name: 'Heute' }).click()
  await expect(page.getByRole('heading', { name: 'Heute', level: 1 })).toBeVisible()
  await page.goto(`/?date=${day(-10)}`)
  await page.getByRole('textbox', { name: 'Gewicht (lb)' }).fill('150,5')
  await page.getByRole('button', { name: 'Eintragen' }).click()
  await expect(page.getByRole('button', { name: 'Ändern' })).toBeVisible()

  // Kept on the server: a new start shows the same. 168 cm are 5 ft 6.1 in.
  await page.goto('/more/profile')
  await expect(page.getByRole('textbox', { name: 'Größe (ft)' })).toHaveValue('5')
  await expect(page.getByRole('textbox', { name: 'Größe (in)' })).toHaveValue('6,1')

  await page.goto('/more/settings')
  await page.getByRole('radiogroup', { name: 'Sprache & Format' }).getByRole('radio', { name: 'English (UK)' }).click()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  const metric = page.getByRole('radiogroup', { name: 'Units' }).getByRole('radio', { name: /^Metric/ })
  await metric.click()
  await expect(metric).toBeChecked()
  // The weigh-in in kg, the field's 2 decimals: 150.5 lb × 0.45359237 = 68.27 kg.
  await page.goto(`/?date=${day(-10)}`)
  await expect(page.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('68.27')
})
