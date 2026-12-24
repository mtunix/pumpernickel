// Supplements (docs/reference/supplements.md, "Supplements & creatine"): one added from a preset under More →
// Supplements, then ticked off on Today.
import { expect, test } from '@playwright/test'

test('add a supplement and mark it taken on Today', async ({ page }) => {
  await page.goto('/more/supplements')
  await page.getByRole('button', { name: 'Add supplement' }).click()
  await page.getByRole('button', { name: 'Vitamin D3' }).click()
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Vitamin D3')
  await page.getByRole('combobox', { name: 'When' }).selectOption('Breakfast')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Vitamin D3 1,000 IU · Breakfast/ })).toBeVisible()

  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Today' }).click()
  await expect(page.getByText('0 of 1 complete')).toBeVisible()
  // Listed under its time of day (the meals below are regions named Breakfast too).
  const breakfast = page.getByRole('region', { name: 'Breakfast' }).filter({ has: page.getByRole('heading', { name: 'Breakfast', level: 3 }) })
  await breakfast.getByRole('button', { name: 'Vitamin D3: not taken' }).click()
  // All taken, the card folds to one line; saved, so a reload shows the same.
  await expect(page.getByText('All 1 taken')).toBeVisible()
  await page.reload()
  await expect(page.getByText('All 1 taken')).toBeVisible()
  await page.getByRole('button', { name: 'Show supplements' }).click()
  await expect(page.getByRole('region', { name: 'Taken' }).getByRole('button', { name: 'Vitamin D3: taken' })).toBeVisible()
})
