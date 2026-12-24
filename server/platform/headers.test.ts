// The headers every answer has (docs/reference/offline.md, "Offline"; docs/reference/accounts.md, "Security headers"):
// the API's, the built app's files (served after createApp, as main.ts does), a refusal and a download alike.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { createApp } from '../app.ts'
import { appWithoutLogin, testDatabase } from '../testing/test-databases.ts'
import { serveClient } from './client.ts'

function builtApp(dir: string) {
  writeFileSync(path.join(dir, 'index.html'), '<html>app</html>')
  mkdirSync(path.join(dir, 'assets'))
  writeFileSync(path.join(dir, 'assets', 'index-abc.js'), 'code')
  writeFileSync(path.join(dir, 'sw.js'), 'worker')
  writeFileSync(path.join(dir, 'manifest.webmanifest'), '{}')
  mkdirSync(path.join(dir, 'icons'))
  writeFileSync(path.join(dir, 'icons', 'icon-192.png'), 'png')
}

test('every answer says nosniff, same-origin referrers and no framing, and not that it is Express', async () => {
  const { orm } = await testDatabase()
  const dir = mkdtempSync(path.join(tmpdir(), 'client-'))
  builtApp(dir)
  const open = appWithoutLogin(orm) // (AUTH=none: the export answers without a sign-in)
  serveClient(open, dir)
  const signIn = createApp(orm) // AUTH=accounts: a 401
  const urls = ['/', '/more/profile', '/sw.js', '/manifest.webmanifest', '/icons/icon-192.png', '/assets/index-abc.js', '/api/health', '/api/export.json']
  const answers = [
    ...(await Promise.all(urls.map(async (url) => [url, await request(open).get(url)] as const))),
    ['/assets/index-old.js', await request(open).get('/assets/index-old.js')] as const, // 404
    ['/api/me', await request(signIn).get('/api/me')] as const, // 401
  ]
  for (const [url, answer] of answers) {
    expect(answer.headers['x-content-type-options'], url).toBe('nosniff')
    expect(answer.headers['referrer-policy'], url).toBe('same-origin')
    // (Express's own page of a path nothing answers keeps its stricter policy: an empty page, nothing to frame.)
    const policy = url === '/assets/index-old.js' ? "default-src 'none'" : "frame-ancestors 'none'"
    expect(answer.headers['content-security-policy'], url).toBe(policy)
    expect(answer.headers['x-powered-by'], url).toBeUndefined()
  }
  // What the browser needs of them still holds: the worker is JavaScript, the manifest a manifest, the export a download.
  const [sw, manifest, exported] = [2, 3, 7].map((i) => answers[i][1])
  expect(sw.headers['content-type']).toMatch(/^(application|text)\/javascript/)
  expect(manifest.headers['content-type']).toMatch(/^application\/manifest\+json/)
  expect(exported.status).toBe(200)
  expect(exported.headers['content-disposition']).toMatch(/^attachment; filename="?training-/)
})
