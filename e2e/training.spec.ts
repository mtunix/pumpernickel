// Training (docs/reference/how-it-counts.md, "How it counts", and docs/reference/screens.md, "Screens"): the day's
// exercises from the starter plan, sets logged one after another, how hard it was, and the day in History. On this
// week's Monday, a Full body A day whatever today is. After it, as it changes the plan: a skill (More → Skills), from its
// first step to the next.
import { expect, test } from '@playwright/test'
import { day, shortDate, thisWeeks } from './app.ts'

test('log the sets of a training day and see it in History', async ({ page }) => {
  const monday = thisWeeks(0)
  await page.goto(`/training?date=${monday}`)
  await expect(page.getByRole('heading', { name: new RegExp(`^${shortDate(monday)}$`), level: 2 })).toBeVisible()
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
  await expect(page.getByRole('cell', { name: new RegExp(`^${shortDate(monday)}: 3 sets, RPE 7$`) })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Personal records' }).getByRole('listitem', { name: 'Back squat' })).toContainText('8 × 60 kg')

  // Back on the day after a reload: the sets and the note were saved on the server.
  await page.goto(`/training?date=${monday}`)
  await expect(page.getByRole('progressbar', { name: '1 of 5 done' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Note for the day' })).toHaveValue('Squats felt solid')
})

test('follow a skill, plan its first step and go on to the next when Training says so', async ({ page }) => {
  await page.goto('/more')
  await page.getByRole('button', { name: /^Skills/ }).click()
  await page.getByRole('button', { name: /^Front lever/ }).click()
  await expect(page).toHaveURL('/more/skills/front-lever')
  await page.getByRole('button', { name: 'Follow', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Follow', exact: true }).click() // (go easy on your elbows)
  await expect(page.getByText('Following', { exact: true })).toBeVisible()

  const weekday = new Date(`${day()}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long' })
  await page.getByRole('button', { name: 'Put it in my plan' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByText(weekday.slice(0, 3), { exact: true }).click()
  await sheet.getByRole('button', { name: 'Put it in my plan' }).click()
  await expect(sheet.getByRole('status')).toHaveText('Tuck front lever is in your plan from today.')
  await sheet.getByRole('button', { name: 'Done' }).click()

  // Two sessions at the target, a week and three days ago.
  const exercises = (await (await page.request.get('/api/exercises')).json()) as { id: number; name: string }[]
  const { id } = exercises.find(({ name }) => name === 'Tuck front lever')!
  for (const date of [day(-7), day(-3)]) {
    await page.request.put(`/api/days/${date}/exercises/${id}`, { data: { setsDone: 3 } })
    for (const set of [1, 2, 3]) expect((await page.request.put(`/api/days/${date}/exercises/${id}/sets/${set}`, { data: { reps: 15 } })).ok()).toBe(true)
  }

  await page.goto('/training')
  const tuck = page.getByRole('listitem', { name: 'Tuck front lever', exact: true })
  await expect(tuck).toBeVisible()
  // On a rest day of Full body it is up next, on the others the last of the day, to open first.
  if (await page.getByRole('heading', { name: 'Later today' }).isVisible()) await tuck.getByRole('button', { name: /^Tuck front lever/ }).click()
  await expect(tuck).toContainText('Ready for the next step')
  await tuck.getByRole('button', { name: 'Next step', exact: true }).click()
  await expect(sheet).toContainText('In your plan, in place of Tuck front lever')
  await sheet.getByRole('button', { name: 'Put it in my plan' }).click()
  await expect(sheet.getByRole('status')).toHaveText('Advanced tuck front lever is in your plan from today.')
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('listitem', { name: 'Advanced tuck front lever' })).toBeVisible()
  await expect(tuck).toHaveCount(0)

  await page.goto('/more/skills/front-lever')
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
})
