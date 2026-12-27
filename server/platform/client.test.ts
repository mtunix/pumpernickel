import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import express from 'express'
import request from 'supertest'
import { clientDir, serveClient } from './client.ts'

function appWithClient() {
  const dir = mkdtempSync(path.join(tmpdir(), 'client-'))
  writeFileSync(path.join(dir, 'index.html'), '<html>app</html>')
  mkdirSync(path.join(dir, 'assets'))
  writeFileSync(path.join(dir, 'assets', 'index-abc.js'), 'code')
  writeFileSync(path.join(dir, 'sw.js'), 'worker')
  writeFileSync(path.join(dir, 'manifest.webmanifest'), '{}')
  mkdirSync(path.join(dir, 'icons'))
  writeFileSync(path.join(dir, 'icons', 'icon-192.png'), 'png')
  const app = express()
  app.get('/api/health', (_req, res) => res.json({ ok: true }))
  serveClient(app, dir)
  return app
}

test("a page's own address gets the app, so a reload shows that page", async () => {
  const app = appWithClient()
  for (const url of ['/', '/training?date=2026-12-14', '/history', '/more', '/more/profile', '/more/foods/recipes']) {
    const response = await request(app).get(url)
    expect(response.status, url).toBe(200)
    expect(response.text, url).toBe('<html>app</html>')
  }
  expect((await request(app).get('/assets/index-abc.js')).text).toBe('code')
  expect((await request(app).get('/api/health')).body).toEqual({ ok: true })
})

test('missing files and unknown API paths stay 404', async () => {
  const app = appWithClient()
  expect((await request(app).get('/assets/index-old.js')).status).toBe(404)
  for (const url of ['/api/nothing', '/API/nothing', '/api']) {
    const answer = await request(app).get(url)
    expect([answer.status, answer.body], url).toEqual([404, { error: 'The server has no such address.' }])
  }
  expect((await request(app).post('/more/profile').set('X-Pumpernickel', '1')).status).toBe(404)
})

test("without the built app's index.html a page is a 404 in one line, without the server's paths", async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => void vi.restoreAllMocks())
  const app = express()
  serveClient(app, mkdtempSync(path.join(tmpdir(), 'client-')))
  const answer = await request(app).get('/training')
  expect([answer.status, answer.type, answer.text]).toEqual([404, 'text/plain', 'Not Found'])
  expect(vi.mocked(console.error).mock.calls).toEqual([['GET /training: 404 ENOENT']])
})

test('the hashed /assets files are cached for good, everything else is asked again each time', async () => {
  const app = appWithClient()
  const immutable = 'public, max-age=31536000, immutable'
  expect((await request(app).get('/assets/index-abc.js')).headers['cache-control']).toBe(immutable)
  for (const url of ['/', '/index.html', '/training', '/more/profile', '/sw.js', '/manifest.webmanifest', '/icons/icon-192.png']) {
    const response = await request(app).get(url)
    expect(response.status, url).toBe(200)
    expect(response.headers['cache-control'], url).toBe('no-cache')
  }
  const missing = await request(app).get('/assets/index-old.js')
  expect(missing.status).toBe(404)
  expect(missing.headers['cache-control']).not.toBe(immutable)
})

test('CLIENT_DIR: unset or empty, dist/; set, that folder, which must hold a build (else the start stops)', () => {
  expect(clientDir(undefined)).toBe('dist')
  expect(clientDir('')).toBe('dist')
  const built = mkdtempSync(path.join(tmpdir(), 'client-'))
  writeFileSync(path.join(built, 'index.html'), '<html>app</html>')
  expect(clientDir(built)).toBe(built)
  expect(clientDir(` ${built} `)).toBe(built)
  expect(clientDir('  ')).toBe('dist')
  const empty = mkdtempSync(path.join(tmpdir(), 'client-'))
  for (const dir of [empty, path.join(empty, 'nothing')])
    expect(() => clientDir(dir)).toThrow(`CLIENT_DIR must be a folder with the built app in it (npm run build), not "${dir}": it has no index.html.`)
})
