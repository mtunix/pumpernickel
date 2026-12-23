// Plan and exercises (docs/reference/screens.md, "Screens", More → Plan and Exercises): a new exercise with its muscle
// groups, put on a rest day of the plan with its sets and reps, then on Training that day.
import { expect, test } from '@playwright/test'
import { saving, thisWeeks } from './app.ts'

test('add an exercise, plan it on a rest day and find it on Training', async ({ page }) => {
  await page.goto('/more')
  await page.getByRole('button', { name: /^Exercises/ }).click()
  await expect(page).toHaveURL('/more/exercises')
  await page.getByRole('textbox', { name: 'New exercise' }).fill('Face pull')
  await page.getByRole('button', { name: 'Add exercise' }).click()
  const facePull = page.getByRole('group', { name: 'Face pull' })
  await expect(facePull).toBeVisible()
  // The groups are pills to tap (the checkbox in each is for screen readers).
  await saving(page, 'PUT', /^\/api\/exercises\/\d+$/, () => facePull.getByText('Shoulders', { exact: true }).click())
  await saving(page, 'PUT', /^\/api\/exercises\/\d+$/, () => facePull.getByText('Rotator cuff', { exact: true }).click())
  await page.reload()
  await expect(facePull.getByRole('checkbox', { name: 'Shoulders' })).toBeChecked()
  await expect(facePull.getByRole('checkbox', { name: 'Rotator cuff' })).toBeChecked()

  // Tuesday is a rest day in Full body.
  await page.goto('/more/plan')
  const tuesday = page.getByRole('region', { name: 'Tuesday' })
  await expect(tuesday).toContainText('Rest day')
  await tuesday.getByRole('combobox', { name: 'Exercise to add' }).selectOption('Face pull')
  await tuesday.getByRole('button', { name: 'Add', exact: true }).click()
  const entry = tuesday.getByRole('group', { name: 'Face pull' })
  // Each field is saved when it is left.
  await entry.getByRole('textbox', { name: 'Sets' }).fill('4')
  await saving(page, 'PUT', /^\/api\/plan\/\d+$/, () => entry.getByRole('textbox', { name: 'Sets' }).blur())
  await entry.getByRole('textbox', { name: 'Reps' }).fill('12–15')
  await saving(page, 'PUT', /^\/api\/plan\/\d+$/, () => entry.getByRole('textbox', { name: 'Reps' }).blur())
  await page.reload()
  await expect(entry.getByRole('textbox', { name: 'Sets' })).toHaveValue('4')
  await expect(entry.getByRole('textbox', { name: 'Reps' })).toHaveValue('12–15')

  // Last week's Tuesday: a day that has been, whatever today is.
  await page.goto(`/training?date=${thisWeeks(1 - 7)}`)
  const card = page.getByRole('listitem', { name: 'Face pull' })
  await expect(card.getByRole('heading', { name: 'Up next' })).toBeVisible()
  await expect(card).toContainText('4 × 12–15')
})
