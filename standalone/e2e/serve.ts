// The web server of the browser journey (playwright.config.ts): builds the app without a server for the root of an
// address and for a folder, and serves both as files, on one port. It has no API and answers any other path with the
// app's page, as a host of static files is told to (GitHub Pages: 404.html).
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { build } from 'vite'

const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-standalone-'))
const places = [
  { base: '/pumpernickel/', files: join(dir, 'folder') },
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
const configFile = join(import.meta.dirname, '../vite.config.ts')
for (const { base, files } of places) await build({ configFile, base, logLevel: 'warn', build: { outDir: files, emptyOutDir: true } })

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url!, 'http://localhost')
  const { base, files } = places.find(({ base }) => pathname.startsWith(base))!
  const name = pathname.slice(base.length)
  const file = extname(name) ? name : 'index.html'
  try {
    const body = readFileSync(join(files, file)) // (URL has taken any .. out of the path)
    response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    response.writeHead(404).end()
  }
})
server.listen(Number(process.env.PORT), 'localhost')
process.on('SIGTERM', () => {
  rmSync(dir, { recursive: true, force: true })
  process.exit(0)
})
