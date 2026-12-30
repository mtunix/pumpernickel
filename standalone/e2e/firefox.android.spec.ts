// Firefox for Android itself, in an emulator (scripts/android-emulator.sh): the setup in a tab opened over the one that has
// the database, as the app on the home screen is beside the tab it was added from. Nothing is set for it: what Android's
// Firefox does to the tab behind is its own (standalone/tabs.ts).
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { firefoxOnAndroid, opensOnAndroid, startFirefoxOnAndroid, walkSetup } from './webdriver.ts'

const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8', timeout: 60_000 })

test('Firefox on Android: the setup in a second tab, over the one with the database, and still there after a reload', async ({ baseURL }, testInfo) => {
  const { port } = new URL(baseURL!)
  adb('reverse', `tcp:${port}`, `tcp:${port}`) // (localhost there is this machine: only that, or https, may keep files)
  const firefox = await startFirefoxOnAndroid({ 'intl.accept_languages': 'en-GB' })
  try {
    await firefox.goto(baseURL!)
    await firefox.sees('Get started', 60_000)
    const before = await firefox.tabs()
    adb('shell', 'am', 'start', ...opensOnAndroid(baseURL!), '-p', firefoxOnAndroid)
    const second = await firefox.patiently(async () => {
      const opened = (await firefox.tabs()).find((tab) => !before.includes(tab))
      if (!opened) throw new Error('No second tab yet.')
      return opened
    }, 'A second tab')
    // (The first one is behind it now, and Firefox has said so to its page.)
    await firefox.patiently(async () => expect(await firefox.script('return document.visibilityState')).toBe('hidden'), 'The first tab is behind')
    await firefox.show(second)
    await walkSetup(firefox)
    await firefox.button('Next')
    await firefox.sees('Food data')
    await firefox.button('Next')
    await firefox.button('Log your first set')
    await firefox.patiently(async () => expect(await firefox.script('return location.pathname')).toMatch(/\/training$/), 'Training')
    await firefox.goto(baseURL!)
    await firefox.sees('Lunch')
  } catch (error) {
    writeFileSync(testInfo.outputPath('phone.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 50_000_000, timeout: 30_000 }))
    throw error
  } finally {
    await firefox.close()
  }
})
