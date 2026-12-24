// A page of a running instance, photographed on a phone, and what its console said (docs/reference/develop.md,
// "Develop"; the run-app skill, .claude/skills/run-app/):
//   node scripts/shot.ts <url> <out.png> [--full-page] [--signed-out]
// signs in as the demo person (demo-data.ts: a dev instance's admin, scripts/dev-instance.ts) unless --signed-out,
// opens url in demo-data.ts's phone-sized Chromium (its service worker allowed, as on a phone), waits until the network
// is quiet and writes the screen (the whole page with --full-page) to out.png. It prints where the page ended up (the
// app may have moved on, e.g. to the first run), then every console message, uncaught error and failed request. Exit 1
// when it can't sign in or the page doesn't load; console errors are printed, not failed on.
import { chromium, type ConsoleMessage, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { demoPerson } from './demo-data.ts'
import { phone } from './phone.ts'

export type ShotOptions = { url: string; out: string; fullPage: boolean; signedOut: boolean }

const usage = [
  'Usage: node scripts/shot.ts <url> <out.png> [--full-page] [--signed-out]',
  '  <url>          a page of a running instance, e.g. http://localhost:4123/training',
  '  <out.png>      where the screenshot goes',
  '  --full-page    the whole page, not only the screen',
  `  --signed-out   without signing in as ${demoPerson.username} first`,
].join('\n')

/** The options of args (process.argv after the script), or what to print and the exit code: --help 0, else 2. */
export function shotOptions(args: string[]): { options: ShotOptions } | { exit: number; text: string } {
  let parsed
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        'full-page': { type: 'boolean', default: false },
        'signed-out': { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    })
  } catch (error) {
    return { exit: 2, text: `${(error as Error).message}\n${usage}` }
  }
  const { values, positionals } = parsed
  if (values.help) return { exit: 0, text: usage }
  if (positionals.length !== 2) return { exit: 2, text: usage }
  const [url, out] = positionals
  if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) return { exit: 2, text: `Not a page's address: ${url}\n${usage}` }
  if (!out.endsWith('.png')) return { exit: 2, text: `The screenshot is a .png: ${out}\n${usage}` }
  return { options: { url, out: resolve(out), fullPage: values['full-page'], signedOut: values['signed-out'] } }
}

/** Where a console message came from: the script's address and line, if the browser says. */
function where(message: ConsoleMessage) {
  const { url, lineNumber } = message.location()
  return url ? ` (${url}:${lineNumber + 1})` : ''
}

/** What photograph uses of a Playwright page. */
export type Tab = Pick<Page, 'on' | 'goto' | 'waitForLoadState' | 'waitForTimeout' | 'screenshot' | 'url'>

/**
 * Opens url on page, waits until the network is quiet and writes the screen (the whole page with fullPage) to out;
 * prints that, then where the page ended up and what the console said, also when something failed.
 */
export async function photograph(page: Tab, { url, out, fullPage }: Pick<ShotOptions, 'url' | 'out' | 'fullPage'>, print = console.log) {
  const said: string[] = []
  let errors = 0
  page.on('console', (message) => {
    if (message.type() === 'error') errors++
    said.push(`console.${message.type()}: ${message.text()}${where(message)}`)
  })
  page.on('pageerror', (error) => {
    errors++
    said.push(`uncaught: ${error.stack ?? error.message}`)
  })
  page.on('requestfailed', (request) => {
    errors++
    said.push(`request failed: ${request.method()} ${request.url()}: ${request.failure()?.errorText}`)
  })
  try {
    const response = await page.goto(url)
    if (response && !response.ok()) throw new Error(`${url} answered ${response.status()}.`)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(500) // the charts' first frame
    await page.screenshot({ path: out, fullPage })
    print(`Wrote ${out}`)
  } finally {
    // Also when it failed: then most of all.
    print(`At: ${page.url()}`)
    print(said.length ? `Console (${said.length}, ${errors} errors):\n${said.map((line) => `  ${line}`).join('\n')}` : 'Console: nothing.')
  }
}

async function main(args: string[]) {
  const parsed = shotOptions(args)
  if ('exit' in parsed) {
    ;(parsed.exit === 0 ? console.log : console.error)(parsed.text)
    return parsed.exit
  }
  const { url, out, fullPage, signedOut } = parsed.options
  const browser = await chromium.launch()
  try {
    // The service worker as on a phone: blocked, the app's registration fails and says so in the console. A new
    // browser's first load comes from the server all the same.
    const context = await browser.newContext({ ...phone, serviceWorkers: 'allow' })
    if (!signedOut) {
      // The context's requests share its cookies: the page is signed in too.
      const answer = await context.request.post(new URL('/api/auth/login', url).href, { data: demoPerson })
      if (!answer.ok())
        throw new Error(
          `Signing in as ${demoPerson.username} failed (${answer.status()} ${await answer.text()}): is ${new URL(url).origin} a dev instance (scripts/dev-instance.ts)?`,
        )
    }
    await photograph(await context.newPage(), { url, out, fullPage })
    return 0
  } finally {
    await browser.close()
  }
}

// Run as a script (not when a test imports it).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = await main(process.argv.slice(2))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
