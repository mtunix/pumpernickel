import request from 'supertest'
import pkg from '../package.json' with { type: 'json' }
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'
import { appVersion } from './version.ts'

afterEach(() => vi.unstubAllEnvs())

test('the version is APP_VERSION when the image was built with one', () => {
  expect(appVersion({ APP_VERSION: '0.1.0' })).toBe('0.1.0')
  expect(appVersion({ APP_VERSION: '0.1.0-edge+0748c39' })).toBe('0.1.0-edge+0748c39')
  expect(appVersion({ APP_VERSION: ' 0.2.0\n' })).toBe('0.2.0')
})

test("without APP_VERSION, or with it empty (an image built without the build arg), it is package.json's with -dev", () => {
  expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
  expect(appVersion({})).toBe(`${pkg.version}-dev`)
  expect(appVersion({ APP_VERSION: '' })).toBe(`${pkg.version}-dev`)
  expect(appVersion({ APP_VERSION: '   ' })).toBe(`${pkg.version}-dev`)
})

test('the health check answers the version', async () => {
  vi.stubEnv('APP_VERSION', '1.2.3-edge+abc1234')
  await request(createApp(openDatabase(':memory:'))).get('/api/health').expect(200, { ok: true, version: '1.2.3-edge+abc1234' })
  vi.stubEnv('APP_VERSION', '')
  await request(createApp(openDatabase(':memory:'))).get('/api/health').expect(200, { ok: true, version: `${pkg.version}-dev` })
})
