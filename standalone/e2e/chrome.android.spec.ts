// Chrome for Android itself, in the version the emulator's system came with (scripts/android-emulator.sh; an old one, as
// phones have): the setup in a second tab, beside the one that has the database. (Playwright runs it, and shows every tab
// as the one in front: Chrome freezes none here, as it does to one long in the background.)
import { _android, expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { food, typeFood } from './browsers.ts'

test('Chrome on Android: the setup in a second tab, a food, and both still there after a reload', async ({ baseURL }, testInfo) => {
  const { port } = new URL(baseURL!)
  execFileSync('adb', ['reverse', `tcp:${port}`, `tcp:${port}`], { timeout: 60_000 }) // (localhost there is this machine)
  const [device] = await _android.devices()
  if (!device) throw new Error('adb knows no Android device (scripts/android-emulator.sh starts one).')
  await device.shell('pm clear com.android.chrome') // (as new)
  const context = await device.launchBrowser({ locale: 'en-GB' })
  try {
    const first = await context.newPage()
    await first.goto(baseURL!)
    await expect(first.getByRole('button', { name: 'Get started' })).toBeVisible({ timeout: 60_000 })

    const page = await context.newPage()
    await page.goto(baseURL!)
    await page.getByRole('button', { name: 'Get started' }).click()
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('radio', { name: 'Male', exact: true }).click()
    await page.getByLabel('Birth date').fill('1994-04-21')
    await page.getByLabel('Height (cm)').fill('180')
    await page.getByLabel('Weight today (kg)').fill('71.5')
    await page.getByRole('radio', { name: /^Mostly sitting/ }).click()
    await page.getByRole('radio', { name: 'Keep' }).click()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('region', { name: 'Your target' })).toContainText('kcal')
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('radio', { name: /^Full body/ }).click()
    await page.getByRole('button', { name: 'Next: your days' }).click()
    await page.getByRole('button', { name: 'Use this plan' }).click()
    await expect(page.getByText(/^Full body: 16 exercises/)).toBeVisible()
    await page.getByRole('button', { name: 'Skip setup' }).click()

    await (await typeFood(page, 'Soup')).add()
    await expect(food(page, 'Soup')).toHaveCount(1)
    await page.reload()
    await expect(food(page, 'Soup')).toHaveCount(1)
    await expect(page.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('71.5')
  } catch (error) {
    writeFileSync(testInfo.outputPath('phone.png'), await device.screenshot())
    throw error
  } finally {
    await context.close()
    await device.close()
  }
})
