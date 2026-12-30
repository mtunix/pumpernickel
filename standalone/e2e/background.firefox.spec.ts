// Firefox as it is on Android: in every tab that isn't in front it holds back what a worker says to its page, and stops
// the page's timers, which it does nowhere else (dom.suspend_inactive.enabled). The app on the home screen, beside the tab
// it was added from, is that case (standalone/tabs.ts). In 0.8.0 every button of the setup that saves something waited for
// ever there.
import { expect, test } from '@playwright/test'
import { startFirefox } from './webdriver.ts'

test('the setup goes on while the tab with the database is in the background, and then the other way round', async ({ baseURL }) => {
  const firefox = await startFirefox({ 'dom.suspend_inactive.enabled': true, 'intl.accept_languages': 'en-GB' })
  try {
    // That this Firefox does it at all, or the test would show nothing. (On a file of the site: the app's page allows no
    // such worker. By a script of the page's own: a worker that WebDriver's makes belongs to no tab.)
    const first = await firefox.tab()
    await firefox.goto(`${baseURL}icons/icon.svg`)
    await firefox.script(`
      const script = document.createElementNS('http://www.w3.org/2000/svg', 'script')
      script.textContent = \`
        const worker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'])))
        let last = Date.now(), longest = 0
        worker.onmessage = () => {
          longest = Math.max(longest, Date.now() - last)
          last = Date.now()
          document.documentElement.setAttribute('data-silence', longest)
        }\`
      document.documentElement.append(script)`)
    const longestSilence = async () => Number(await firefox.script<string | null>('return document.documentElement.getAttribute("data-silence")'))
    await firefox.patiently(async () => expect(await longestSilence()).toBeGreaterThan(0), 'The worker is heard')
    const second = await firefox.newTab()
    await firefox.show(second)
    await new Promise((resolve) => setTimeout(resolve, 3000))
    await firefox.show(first)
    await firefox.patiently(async () => expect(await longestSilence()).toBeGreaterThan(2000), 'The worker was not heard in the background', 3000)

    await firefox.goto(baseURL!)
    await firefox.sees('Get started')
    await firefox.show(second)
    await firefox.goto(baseURL!)
    await firefox.button('Get started')
    await firefox.button('Next')
    await firefox.radio('Male')
    await firefox.fill('Birth date', '1994-04-21')
    await firefox.fill('Height (cm)', '180')
    await firefox.fill('Weight today (kg)', '71.5')
    await firefox.radio('Mostly sitting')
    await firefox.radio('Keep')
    await firefox.button('Save')
    await firefox.sees('Your target')
    await firefox.button('Next')
    await firefox.radio('Full body')
    await firefox.button('Next: your days')
    await firefox.button('Use this plan')
    await firefox.sees('Full body: 16 exercises')

    // The first tab in front: now it is the second one, with the database, that is cut off.
    await firefox.show(first)
    await firefox.button('Skip setup')
    await firefox.sees('Lunch')
  } finally {
    await firefox.close()
  }
})
