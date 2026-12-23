// Diary (docs/reference/diary.md, "Diary"): a food of one's own, made from the add sheet and logged to a meal; a quick
// add counted from its macros; the meal saved as a combo and logged again in one go; and the day's numbers on Today.
import { expect, test, type Page } from '@playwright/test'

/** A number of the day's card on Today ("Target", "Eaten"), as a number. */
async function figure(page: Page, term: string) {
  const text = await page
    .locator('dt', { hasText: new RegExp(`^${term}$`) })
    .locator('xpath=following-sibling::dd[1]')
    .textContent()
  return Number(text!.replace(/[,+]/g, ''))
}

/** Today's "kcal left today", which shows the target less what was eaten. */
const kcalLeft = (page: Page) => page.getByText('kcal left today', { exact: true }).locator('xpath=preceding-sibling::p[1]')

test('log a food of your own, a quick add and a combo, and see the day add up', async ({ page }) => {
  await page.goto('/')
  const breakfast = page.getByRole('region', { name: 'Breakfast' })
  await expect(breakfast).toContainText('0 kcal')

  // A food the search doesn't know (no food data here): made from the add sheet, then logged.
  await breakfast.getByRole('button', { name: 'Add to Breakfast' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('searchbox', { name: 'Search foods' }).fill('Rye porridge')
  await expect(sheet.getByText('Nothing found in your foods.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Create food' }).click()
  await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('Rye porridge')
  await sheet.getByRole('textbox', { name: 'kcal' }).fill('120')
  await sheet.getByRole('textbox', { name: 'Protein (g)' }).fill('4')
  await sheet.getByRole('textbox', { name: 'Carbs (g)' }).fill('21')
  await sheet.getByRole('textbox', { name: 'Fat (g)' }).fill('2')
  await sheet.getByRole('button', { name: 'Create and continue' }).click()
  await expect(sheet.getByRole('heading', { name: 'How much?' })).toBeVisible()
  // 250 g of 120 kcal per 100 g: 300 kcal, protein 10 g, carbs 52.5 g, fat 5 g.
  await sheet.getByRole('textbox', { name: 'Amount (g)' }).fill('250')
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(sheet).toBeHidden()
  await expect(breakfast.getByRole('button', { name: 'Rye porridge 250 g 300 kcal P 10 · C 52.5 · F 5 g' })).toBeVisible()
  await expect(breakfast).toContainText('P 10 · C 52.5 · F 5 g300 kcal')
  expect(await figure(page, 'Eaten')).toBe(300)

  // A quick add without kcal: 30 g protein, 50 g carbs, 10 g fat are 4 × 30 + 4 × 50 + 9 × 10 = 410 kcal.
  const lunch = page.getByRole('region', { name: 'Lunch' })
  await lunch.getByRole('button', { name: 'Add to Lunch' }).click()
  await sheet.getByRole('button', { name: 'Quick add' }).click()
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Canteen lunch')
  await sheet.getByRole('textbox', { name: 'Protein (g)' }).fill('30')
  await sheet.getByRole('textbox', { name: 'Carbs (g)' }).fill('50')
  await sheet.getByRole('textbox', { name: 'Fat (g)' }).fill('10')
  await expect(sheet.getByText('≈ 410 kcal from macros')).toBeVisible()
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(sheet).toBeHidden()
  await expect(lunch.getByRole('button', { name: /^Canteen lunch .*410 kcal/ })).toBeVisible()
  expect(await figure(page, 'Eaten')).toBe(710)

  // Breakfast as a combo, logged again as dinner.
  await breakfast.getByRole('button', { name: 'Save as combo' }).click()
  await page.getByRole('form', { name: 'Save as combo' }).getByRole('textbox').fill('Porridge breakfast')
  await page.getByRole('button', { name: 'Save combo' }).click()
  await expect(page.getByText('Saved as combo "Porridge breakfast". It shows up in the add sheet.')).toBeVisible()
  const dinner = page.getByRole('region', { name: 'Dinner' })
  await dinner.getByRole('button', { name: 'Add to Dinner' }).click()
  await sheet.getByRole('searchbox', { name: 'Search foods' }).fill('Porridge')
  await sheet.getByRole('button', { name: /^Porridge breakfast/ }).click()
  await expect(sheet.getByRole('heading', { name: 'Log combo' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Add 1 food' }).click()
  await expect(sheet).toBeHidden()
  await expect(dinner.getByRole('button', { name: /^Rye porridge 250 g 300 kcal/ })).toBeVisible()

  // The day: 300 + 410 + 300 eaten, and the kcal left are the target less that.
  await page.reload()
  await expect(breakfast).toContainText('300 kcal')
  await expect(lunch).toContainText('410 kcal')
  await expect(dinner).toContainText('300 kcal')
  expect(await figure(page, 'Eaten')).toBe(1010)
  const target = await figure(page, 'Target')
  await expect(kcalLeft(page)).toHaveText((target - 1010).toLocaleString('en-GB'))
})
