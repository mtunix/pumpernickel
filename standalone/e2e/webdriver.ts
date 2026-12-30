// Firefox as its own driver (geckodriver, WebDriver) runs it, for what Playwright's can't show: that one keeps every tab
// active, so nothing of what a browser does to a tab in the background ever happens there. Both programs have to be
// installed (GitHub's Ubuntu runners have them); GECKODRIVER names another copy of the driver.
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

/** A Firefox without a window, with a new profile and these settings (about:config). */
export async function startFirefox(prefs: Record<string, string | number | boolean>) {
  const [port, marionette, socket] = [await freePort(), await freePort(), await freePort()]
  const driver = spawn(process.env.GECKODRIVER ?? 'geckodriver', [`--port=${port}`, `--marionette-port=${marionette}`, `--websocket-port=${socket}`], {
    stdio: 'ignore',
  })
  let failed: Error | undefined
  driver.on('error', (error) => (failed = new Error(`geckodriver did not start (is it installed?): ${error.message}`)))
  const base = `http://127.0.0.1:${port}`
  let session = ''

  async function send<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${base}${session}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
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
          const shown = session ? await script<string>('return document.body.innerText').catch(() => '') : ''
          throw new Error(`${what}: not in ${ms} ms. The page says:\n${shown.slice(0, 600)}`, { cause: error })
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
  }

  const script = <T>(code: string, ...args: unknown[]) => send<T>('POST', '/execute/sync', { script: code, args })
  const find = async (xpath: string) => (await send<Record<string, string>>('POST', '/element', { using: 'xpath', value: xpath }))[elementKey]
  const click = (xpath: string, what: string) => patiently(async () => send('POST', `/element/${await find(xpath)}/click`, {}), what)

  async function close() {
    if (session) await send('DELETE', '').catch(() => {})
    driver.kill()
  }

  try {
    await patiently(() => send('GET', '/status'), 'geckodriver')
    const { sessionId } = await send<{ sessionId: string }>('POST', '/session', {
      capabilities: { alwaysMatch: { 'moz:firefoxOptions': { args: ['-headless', '--width=480', '--height=900'], prefs } } },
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
    newTab: async () => (await send<{ handle: string }>('POST', '/window/new', { type: 'tab' })).handle,
    button: (name: string) => click(`//button[normalize-space()=${quoted(name)}]`, `Button ${name}`),
    /** A choice, by how its text starts. */
    radio: (name: string) => click(`//*[@role='radio'][starts-with(normalize-space(), ${quoted(name)})]`, `Choice ${name}`),
    fill: (label: string, text: string) =>
      patiently(async () => {
        const field = await find(`//label[starts-with(normalize-space(), ${quoted(label)})]//input`)
        await send('POST', `/element/${field}/value`, { text })
      }, `Field ${label}`),
    /** Waits until the page shows an element with this text. */
    sees: (text: string, ms?: number) => patiently(() => find(`//body//*[not(self::script)][text()[contains(., ${quoted(text)})]]`), `"${text}"`, ms),
    patiently,
  }
}
