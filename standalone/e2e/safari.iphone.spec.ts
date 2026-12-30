// Safari on an iPhone, in Xcode's simulator: WebKit as Apple ships it, with its files (OPFS), workers and locks. Playwright's
// WebKit is another build, on Linux.
import { test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { startSafariOnIphone, walkSetup } from './webdriver.ts'

test('Safari on an iPhone: the setup, also in a second tab, and still there after a reload', async ({ baseURL }, testInfo) => {
  const safari = await startSafariOnIphone()
  try {
    await safari.goto(baseURL!)
    await safari.sees('Get started', 60_000)
    await safari.sees('home screen') // (client/setup/HomeScreenFirst.tsx, which only this Safari shows)
    const second = await safari.newTab()
    await safari.show(second)
    await safari.goto(baseURL!)
    await walkSetup(safari)
    await safari.button('Next')
    await safari.sees('Food data')
    await safari.button('Next')
    await safari.button('Log your first set')
    await safari.goto(baseURL!)
    await safari.sees('Lunch')
  } catch (error) {
    execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', testInfo.outputPath('phone.png')], { timeout: 60_000 })
    throw error
  } finally {
    await safari.close()
  }
})
