// The README's screenshots (npm run screenshots): the built app (npm run build) on a fresh, temporary data folder
// (dev-instance.ts's startInstance, on port 3931), with six weeks of made-up data for a made-up person (demo-data.ts:
// weigh-ins, the starter plan's sets, meals of their own foods), photographed in a phone-sized Chromium. Writes
// docs/screenshots/*.png; nothing touches data/.
import { chromium, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { seedDemoData } from './demo-data.ts'
import { startInstance } from './dev-instance.ts'
import { phone } from './phone.ts'

const out = join(import.meta.dirname, '..', 'docs', 'screenshots')

/** A screenshot of the phone's screen at `path`, scrolled so that `at` (if given) is just under the header. */
async function shoot(page: Page, name: string, path: string, at?: Locator) {
  await page.goto(path)
  await page.getByRole('navigation', { name: 'Main' }).waitFor()
  await at?.waitFor()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500) // the charts' first frame, and the cards above `at` at their full height
  if (at) {
    await at.evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 76))
    await page.waitForTimeout(200)
  }
  await page.screenshot({ path: join(out, `${name}.png`) })
  console.log(`docs/screenshots/${name}.png`)
}

const instance = await startInstance({ port: 3931 })
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ ...phone, baseURL: instance.url })
  const page = await context.newPage()
  const { trainingDay } = await seedDemoData(page)

  mkdirSync(out, { recursive: true })
  await shoot(page, 'today', '/', page.getByRole('heading', { name: /^\w+day \d+ \w+$/ }))
  await shoot(page, 'diary', '/', page.getByRole('region', { name: 'Breakfast' }))
  await shoot(page, 'training', `/training?date=${trainingDay}`)
  await shoot(page, 'nutrition', '/history')
  await shoot(page, 'weight', '/history', page.getByRole('heading', { name: 'Weight', exact: true }))
  await shoot(page, 'training-history', '/history', page.getByRole('heading', { name: 'Muscle groups per week' }))
} finally {
  await browser.close()
  await instance.stop()
}
