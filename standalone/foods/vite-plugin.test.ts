// The food packs beside a built app that is tried out (npm run preview:standalone).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import { foodPacksBeside } from './vite-plugin.ts'

test('a pack is handed out as it is, not as something the browser unpacks on the way', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pumpernickel-preview-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'dist/foods'), { recursive: true })
  writeFileSync(join(root, 'dist/foods/off-de.json.gz'), 'packed')
  const server = await preview({
    configFile: false,
    root,
    base: '/app/',
    logLevel: 'silent',
    plugins: [foodPacksBeside('no-folder')],
    preview: { host: '127.0.0.1', port: 0 },
  })
  onTestFinished(() => server.close())
  const answer = await fetch(new URL('/app/foods/off-de.json.gz', server.resolvedUrls!.local[0]), { headers: { 'Accept-Encoding': 'gzip' } })
  expect(answer.status).toBe(200)
  expect(answer.headers.get('Content-Encoding')).toBeNull()
  expect(answer.headers.get('Content-Length')).toBe('6')
  expect(await answer.text()).toBe('packed')
})
