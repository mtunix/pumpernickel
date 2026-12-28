// The web server of the browser journey (playwright.config.ts): builds the app without a server for the root of an
// address and for two folders, and serves them as files, on one port. As GitHub Pages does, it answers an address that is
// no file with 404.html and that status. The second folder, /older/, has the build an older version would be (tabs.ts):
// on the same address the browser gives it the same storage. The foods it offers are the samples' packs.
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { build } from 'vite'
import { samplePacks } from '../testing/food-packs.ts'
import { stoppingCode } from './stopping.ts'

const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-standalone-'))
const places = [
  { base: '/pumpernickel/', files: join(dir, 'folder') },
  { base: '/older/', files: join(dir, 'older'), madeAt: '1' },
  { base: '/', files: join(dir, 'root') },
]
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}
const packs = await samplePacks()
process.env.FOOD_PACKS = packs.out // (vite.config.ts)
const configFile = join(import.meta.dirname, '../vite.config.ts')
for (const { base, files, madeAt } of places) {
  if (madeAt) process.env.SOURCE_DATE_EPOCH = madeAt
  else delete process.env.SOURCE_DATE_EPOCH
  await build({ configFile, base, logLevel: 'warn', build: { outDir: files, emptyOutDir: true } })
}
packs.remove()

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url!, 'http://localhost')
  const { base, files } = places.find(({ base }) => pathname.startsWith(base))!
  const name = pathname.slice(base.length) || 'index.html'
  try {
    const file = readFileSync(join(files, name)) // (URL has taken any .. out of the path)
    const stopping = /^assets\/worker-.*\.js$/.test(name) && request.headers.cookie?.includes('stopping')
    const body = stopping ? stoppingCode + String(file) : file
    response.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream' }).end(body)
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/html' }).end(readFileSync(join(files, '404.html')))
  }
})
server.listen(Number(process.env.PORT), 'localhost')
process.on('SIGTERM', () => {
  rmSync(dir, { recursive: true, force: true })
  process.exit(0)
})
