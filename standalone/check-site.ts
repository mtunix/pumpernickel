// Is a built site fit to be published? Goes through it as a person's phone would, in Chromium, with its own food packs:
//   SITE_URL=https://<site>/ node standalone/check-site.ts dist-standalone   (served here, in SITE_URL's folder)
//   node standalone/check-site.ts https://<site>/                            (one that is out there)
// The Site workflow runs it between the build and the publishing: what a month's packs are like is in no test. It opens an
// address inside the app, finds a generic food, downloads the smallest English-speaking country's products and finds
// one, and opens the app again without a connection. The files are served as GitHub Pages does: 404.html for what is no
// file, a .gz as it is, no header of ours. A failure exits with 1 and leaves a picture in test-results/.
import { chromium, expect } from '@playwright/test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { isUrl } from '../server/food-data/download.ts'
import type { FoodPacks } from '../server/food-data/pack.ts'
import { siteFolder } from './site-address.ts'

/** What GitHub Pages takes ("Published GitHub Pages sites may be no larger than 1 GB"). */
const mostBytes = 1_000_000_000
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gz': 'application/gzip',
  '.webmanifest': 'application/manifest+json',
}

/** The folder's files on a port of this computer, below the path base. */
async function serve(folder: string, base: string) {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost')
    const name = pathname.startsWith(base) ? pathname.slice(base.length) || 'index.html' : '404.html'
    try {
      const body = readFileSync(join(folder, name)) // (URL has taken any .. out of the path)
      response.writeHead(name === '404.html' ? 404 : 200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream', 'Content-Length': body.length })
      response.end(request.method === 'HEAD' ? undefined : body)
    } catch {
      response.writeHead(404, { 'Content-Type': types['.html'] }).end(readFileSync(join(folder, '404.html')))
    }
  })
  await new Promise<void>((listening) => server.listen(0, 'localhost', listening))
  return { address: `http://localhost:${(server.address() as AddressInfo).port}${base}`, close: () => server.close() }
}

/** Every pack of the list is there, whole and not unpacked on the way. */
async function checkPacks(address: string) {
  const list = await fetch(`${address}foods/foods.json`)
  if (!list.ok) throw new Error(`The site has no foods: foods/foods.json is HTTP ${list.status}`)
  const { made, packs } = (await list.json()) as FoodPacks
  for (const { file, bytes } of packs) {
    const { ok, status, headers } = await fetch(`${address}foods/${file}`, { method: 'HEAD', headers: { 'Accept-Encoding': 'gzip' } })
    if (!ok) throw new Error(`foods/${file} is HTTP ${status}`)
    if (headers.has('content-encoding')) throw new Error(`foods/${file} comes with a Content-Encoding: the browser would unpack it`)
    if (Number(headers.get('content-length')) !== bytes) throw new Error(`foods/${file} has ${headers.get('content-length')} bytes, the list says ${bytes}`)
  }
  console.log(`${packs.length} packs of ${made}`)
}

async function tryApp(address: string) {
  const profile = mkdtempSync(join(tmpdir(), 'pumpernickel-site-'))
  // New Zealand: foods in English and few products (14,000).
  const context = await chromium.launchPersistentContext(profile, {
    viewport: { width: 412, height: 839 },
    hasTouch: true,
    locale: 'en-NZ',
    timezoneId: 'Pacific/Auckland',
  })
  const page = context.pages()[0]
  const faults: string[] = []
  page.on('pageerror', (error) => faults.push(String(error)))
  context.on('request', (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(address)) faults.push(`Asked elsewhere: ${request.url()}`)
  })
  try {
    await page.goto(`${address}more/data`)
    await page.getByRole('button', { name: 'Skip setup' }).click({ timeout: 60_000 })
    const lunch = page.getByRole('region', { name: 'Lunch' })
    await lunch.waitFor()
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))

    await page.goto(`${address}more/data`)
    await expect(page.getByText(/foods without a brand, from USDA/)).toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: /^Download \d/ }).click()
    const here = page.getByText(/products from Open Food Facts, as of/)
    await expect(here).toBeVisible({ timeout: 300_000 })
    console.log(await here.innerText())

    await context.setOffline(true)
    await page.goto(address)
    await lunch.getByRole('button', { name: 'Add to Lunch' }).click()
    const sheet = page.getByRole('dialog')
    for (const [group, words, named] of [
      ['Generic (USDA)', 'apple raw', /^Apples, raw/],
      ['Products in New Zealand', 'milk', /milk/i],
    ] as const) {
      await sheet.getByRole('searchbox').fill(words)
      const first = sheet.getByRole('region', { name: group }).getByRole('button', { name: named }).first()
      await expect(first).toBeVisible({ timeout: 15_000 })
      console.log(`${group}, "${words}": ${(await first.innerText()).replaceAll('\n', ' ')}`)
    }
    expect(faults).toEqual([])
  } catch (error) {
    await page.screenshot({ path: 'test-results/site.png' })
    throw error
  } finally {
    await context.close()
    rmSync(profile, { recursive: true, force: true })
  }
}

async function check(address: string) {
  await checkPacks(address)
  await tryApp(address)
  console.log('The site works.')
}

const what = process.argv[2]
if (!what) throw new Error('Which site? A folder, or an address with https://')
if (isUrl(what)) await check(what.endsWith('/') ? what : `${what}/`)
else {
  const folder = resolve(what)
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  const bytes = files.reduce((sum, { parentPath, name }) => sum + statSync(join(parentPath, name)).size, 0)
  console.log(`${files.length} files, ${Math.round(bytes / 1e6)} MB`)
  if (bytes > mostBytes) throw new Error(`GitHub Pages takes sites up to ${mostBytes / 1e6} MB`)
  const { address, close } = await serve(folder, siteFolder(process.env.SITE_URL))
  await check(address).finally(close)
}
