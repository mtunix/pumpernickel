// The browser of the journeys: one with a profile on disk, as a person's is. (Playwright's usual one is a private
// window, which keeps no files in WebKit.) Its window is a phone's.
import { chromium, firefox, test as base, webkit, type Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export { expect } from '@playwright/test'

export type Engine = 'chromium' | 'firefox' | 'webkit'

const engines = { chromium, firefox, webkit }

/** A browser that has never seen the app; close deletes its profile. */
export async function newBrowser(engine: Engine, baseURL: string | undefined) {
  const profile = mkdtempSync(join(tmpdir(), 'pumpernickel-profile-'))
  const context = await engines[engine].launchPersistentContext(profile, {
    baseURL,
    viewport: { width: 412, height: 839 },
    hasTouch: true,
    locale: 'en-GB',
    timezoneId: 'Europe/London', // (with foods from the USDA: standalone/foods/suggested-country.ts)
    acceptDownloads: true,
    ...(engine === 'webkit' && process.env.WEBKIT_PATH && { executablePath: process.env.WEBKIT_PATH }),
  })
  const close = async () => {
    await context.close()
    rmSync(profile, { recursive: true, force: true })
  }
  return { context, close }
}

export const test = base.extend<{ engine: Engine }>({
  engine: ['chromium', { option: true }],
  context: async ({ engine, baseURL }, give) => {
    const { context, close } = await newBrowser(engine, baseURL)
    await give(context)
    await close()
  },
  page: async ({ context }, give) => give(context.pages()[0] ?? (await context.newPage())),
})

/** Past the first-run setup, to Today. */
export async function skipSetup(page: Page) {
  await page.getByRole('button', { name: 'Skip setup' }).click()
  await page.getByRole('region', { name: 'Lunch' }).waitFor()
}

/** Types a food into Today's lunch; add makes the last tap. */
export async function typeFood(page: Page, name: string) {
  await page.getByRole('region', { name: 'Lunch' }).getByRole('button', { name: 'Add to Lunch' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Quick add' }).click()
  await sheet.getByRole('textbox', { name: 'Name' }).fill(name)
  await sheet.getByRole('textbox', { name: 'kcal' }).fill('380')
  return { add: () => sheet.getByRole('button', { name: 'Add', exact: true }).click() }
}

/** A food in Today's lunch. */
export const food = (page: Page, name: string) => page.getByRole('region', { name: 'Lunch' }).getByRole('button', { name: new RegExp(`^${name}.*380 kcal`) })
