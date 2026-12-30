// Browsers as they are, run by their makers' own drivers (WebDriver: geckodriver, safaridriver), for what Playwright's can't
// show. Those keep every tab active, so nothing of what a browser does to a tab in the background ever happens there, and
// their Firefox and WebKit are no phone's. Browser and driver have to be installed (GitHub's runners have them); GECKODRIVER names another copy.
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'

const elementKey = 'element-6066-11e4-a52e-4f735466cecf' // (the standard's name for an element's id)

async function freePort() {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** An XPath text: names with an apostrophe go in double quotes. */
const quoted = (text: string) => (text.includes("'") ? `"${text}"` : `'${text}'`)

type Prefs = Record<string, string | number | boolean>

/** A Firefox without a window, with a new profile and these settings (about:config). */
export const startFirefox = (prefs: Prefs) => geckodriver({ args: ['-headless', '--width=480', '--height=900'], prefs })

/** What opens an address in the Firefox of an Android device, as another app opens a link: a new tab, in front. */
export const opensOnAndroid = (url: string) => [
  ...['-a', 'android.intent.action.VIEW', '-d', url],
  ...['--ez', 'performancetest', 'true'], // (without Firefox's own welcome over it: an emulator needs no more for that)
]

/** The Firefox of the Android device that adb knows (scripts/android-emulator.sh), with a new profile. */
export const startFirefoxOnAndroid = (prefs: Prefs) =>
  geckodriver({ androidPackage: firefoxOnAndroid, androidIntentArguments: opensOnAndroid('about:blank'), prefs })
export const firefoxOnAndroid = 'org.mozilla.firefox'

/** Safari on an iPhone of Xcode's simulator (macOS; the driver is Safari's own): the one IPHONE_UDID names, or any. */
export async function startSafariOnIphone(tries = 4): Promise<Browser> {
  const port = await freePort()
  try {
    const iphone = {
      platformName: 'iOS',
      browserName: 'Safari',
      'safari:useSimulator': true,
      'safari:deviceType': 'iPhone',
      ...(process.env.IPHONE_UDID && { 'safari:deviceUDID': process.env.IPHONE_UDID }),
    }
    // (In the page: a tip of a new Safari's own lies over it, and takes what its driver taps there.)
    return await drive('safaridriver', [`--port=${port}`], port, iphone, true)
  } catch (error) {
    // (Its driver gives Safari some 40 s to come up, which on a phone just started may not do.)
    if (tries <= 1) throw error
    return startSafariOnIphone(tries - 1)
  }
}

async function geckodriver(options: Record<string, unknown>) {
  const [port, marionette, socket] = [await freePort(), await freePort(), await freePort()]
  const args = [`--port=${port}`, `--marionette-port=${marionette}`, `--websocket-port=${socket}`]
  return drive(process.env.GECKODRIVER ?? 'geckodriver', args, port, { 'moz:firefoxOptions': options })
}

/**
 * A browser run by its driver, the program command, which listens on port. With inPage a click or a text comes from a script
 * in the page, not as from a finger.
 */
async function drive(command: string, args: string[], port: number, capabilities: Record<string, unknown>, inPage = false) {
  const driver = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'] })
  let failed: Error | undefined
  driver.on('error', (error) => (failed = new Error(`${command} did not start (is it installed?): ${error.message}`)))
  const base = `http://127.0.0.1:${port}`
  let session = ''

  async function send<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${base}${session}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(120_000), // (a browser that says nothing any more; a phone's start takes a minute)
    })
    const { value } = (await response.json()) as { value: T & { message?: string } }
    if (!response.ok) throw new Error(`${method} ${path}: ${value.message}`)
    return value
  }

  /** work, tried again until it goes through; after ms its last error, with what the page shows. */
  async function patiently<T>(work: () => Promise<T>, what: string, ms = 20_000): Promise<T> {
    const until = Date.now() + ms
    for (;;) {
      try {
        return await work()
      } catch (error) {
        if (failed) throw failed
        if (Date.now() > until) {
          const shown = session
            ? await script<string>('return `${location.href} (${document.readyState}) says:\\n${document.body?.innerText}`').catch(
                (e: Error) => `gives no answer: ${e.message}`,
              )
            : 'is not there yet.'
          throw new Error(`${what}: not in ${ms} ms. The page ${shown.slice(0, 700)}`, { cause: error })
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
  }

  const script = <T>(code: string, ...args: unknown[]) => send<T>('POST', '/execute/sync', { script: code, args })
  const find = async (xpath: string) => (await send<Record<string, string>>('POST', '/element', { using: 'xpath', value: xpath }))[elementKey]
  const click = (xpath: string, what: string) =>
    patiently(async () => {
      const element = await find(xpath)
      await script('arguments[0].scrollIntoView({ block: "center" })', { [elementKey]: element }) // (not under the header)
      if (inPage) await script('arguments[0].click()', { [elementKey]: element })
      else await send('POST', `/element/${element}/click`, {})
    }, what)

  async function close() {
    if (session) await send('DELETE', '').catch(() => {})
    driver.kill()
  }

  try {
    await patiently(() => send('GET', '/status'), command, 60_000)
    const { sessionId } = await send<{ sessionId: string }>('POST', '/session', {
      capabilities: { alwaysMatch: capabilities },
    })
    session = `/session/${sessionId}`
  } catch (error) {
    await close()
    throw error
  }

  return {
    close,
    script,
    goto: (url: string) => send('POST', '/url', { url }),
    /** The tab in front. */
    tab: () => send<string>('GET', '/window'),
    /** Brings a tab to the front; the others are in the background then. */
    show: (handle: string) => send('POST', '/window', { handle }),
    tabs: () => send<string[]>('GET', '/window/handles'),
    newTab: async () => (await send<{ handle: string }>('POST', '/window/new', { type: 'tab' })).handle,
    button: (name: string) => click(`//button[normalize-space()=${quoted(name)}]`, `Button ${name}`),
    /** A choice, by how its text starts. */
    radio: (name: string) => click(`//*[@role='radio'][starts-with(normalize-space(), ${quoted(name)})]`, `Choice ${name}`),
    fill: (label: string, text: string) =>
      patiently(async () => {
        const field = await find(`//label[starts-with(normalize-space(), ${quoted(label)})]//input`)
        // (A date's field takes keys in another way in each browser: it gets its value as a picker gives it.)
        const filled = await script<boolean>(
          `const [field, text, always] = arguments
          if (field.type !== 'date' && !always) return false
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, text)
          return field.dispatchEvent(new Event('input', { bubbles: true }))`,
          { [elementKey]: field },
          text,
          inPage,
        )
        if (!filled) await send('POST', `/element/${field}/value`, { text })
      }, `Field ${label}`),
    /** Waits until the page shows an element with this text. */
    sees: (text: string, ms?: number) => patiently(() => find(`//body//*[not(self::script)][text()[contains(., ${quoted(text)})]]`), `"${text}"`, ms),
    patiently,
  }
}

export type Browser = Awaited<ReturnType<typeof drive>>

/** The setup in the tab in front, from its first step to the plan added: each button that waits for the database. */
export async function walkSetup(browser: Browser) {
  await browser.button('Get started')
  await browser.button('Next')
  await browser.radio('Male')
  await browser.fill('Birth date', '1994-04-21')
  await browser.fill('Height (cm)', '180')
  await browser.fill('Weight today (kg)', '71.5')
  await browser.radio('Mostly sitting')
  await browser.radio('Keep')
  await browser.button('Save')
  await browser.sees('Your target')
  await browser.button('Next')
  await browser.radio('Full body')
  await browser.button('Next: your days')
  await browser.button('Use this plan')
  await browser.sees('Full body: 16 exercises')
}
