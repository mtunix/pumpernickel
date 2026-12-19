import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import type { AppOptions } from '../app.ts'
import { serveClient } from './client.ts'
import { rateLimitRules, rateLimitScale, trustProxySetting } from './rate-limit.ts'
import { testApp } from '../testing/test-databases.ts'

// The other tests run with the real limits (createApp's default) and stay well below them: the whole suite also
// passes with half of each limit. These use small numbers where waiting for the real ones would be slow.

const newApp = async (options: AppOptions = {}) => (await testApp({}, options)).app
const generalLimit = async (limit: number, options: AppOptions = {}) =>
  await newApp({ ...options, rateLimit: { ...options.rateLimit, rules: { general: { limit, windowMs: 60_000 } } } })
const english = 'Too many requests. Try again in a minute.'

test('every request counts against the general limit: RateLimit headers, then a 429 in JSON', async () => {
  const app = await generalLimit(3)
  for (const remaining of [2, 1, 0]) {
    const response = await request(app).get('/api/settings').expect(200)
    expect(response.headers.ratelimit).toMatch(new RegExp(`^"general"; r=${remaining}; t=(59|60)$`))
    expect(response.headers['ratelimit-policy']).toMatch(/^"general"; q=3; w=60; pk=:[\w+/=]+:$/)
    expect(Object.keys(response.headers).filter((name) => name.startsWith('x-ratelimit'))).toEqual([])
  }
  const limited = await request(app).get('/api/settings').expect(429)
  expect(limited.body).toEqual({ error: english })
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0)
  expect(Number(limited.headers['retry-after'])).toBeLessThanOrEqual(60)
  // writes too, and before anything else runs: nothing is stored
  await request(app).put('/api/settings').send({ units: 'imperial' }).expect(429)
})

test('the 429 is in the language of the request, or the one set in the app', async () => {
  const app = await generalLimit(1)
  await request(app).get('/api/settings').expect(200)
  expect((await request(app).get('/api/settings').set('Accept-Language', 'de-DE').expect(429)).body).toEqual({
    error: 'Zu viele Anfragen. Versuch es in einer Minute nochmal.',
  })

  const longer = await newApp({ rateLimit: { rules: { export: { limit: 1, windowMs: 15 * 60_000 } } } })
  await request(longer).put('/api/settings').send({ language: 'de-DE' }).expect(200)
  await request(longer).get('/api/export.json').expect(200)
  expect((await request(longer).get('/api/export.json').set('Accept-Language', 'en-GB').expect(429)).body).toEqual({
    error: 'Zu viele Anfragen. Versuch es in 15 Minuten nochmal.',
  })
})

test('pages and built files count too (client.ts after createApp); their 429 is plain text', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'client-'))
  writeFileSync(path.join(dir, 'index.html'), '<html>app</html>')
  mkdirSync(path.join(dir, 'assets'))
  writeFileSync(path.join(dir, 'assets', 'index-abc.js'), 'code')
  const app = await generalLimit(2)
  serveClient(app, dir)
  expect((await request(app).get('/training').expect(200)).text).toBe('<html>app</html>')
  await request(app).get('/assets/index-abc.js').expect(200)
  const page = await request(app).get('/more/profile').expect(429)
  expect(page.headers['content-type']).toMatch(/^text\/plain/)
  expect(page.text).toBe(english)
  expect((await request(app).get('/api/settings').expect(429)).body).toEqual({ error: english })
})

test("/api/health is never limited and uses up nothing (the container's healthcheck)", async () => {
  const app = await generalLimit(2)
  for (let i = 0; i < 10; i++) {
    const health = await request(app).get('/api/health').expect(200)
    expect(health.headers.ratelimit).toBeUndefined()
  }
  await request(app).get('/api/settings').expect(200)
  await request(app).get('/api/settings').expect(200)
  await request(app).get('/api/settings').expect(429)
  await request(app).get('/api/health').expect(200)
})

test("the groups' numbers are the spec's (Rate limits)", () => {
  const minute = 60_000
  expect(rateLimitRules).toEqual({
    general: { limit: 1000, windowMs: minute },
    ontImport: { limit: 10, windowMs: 15 * minute },
    foodImport: { limit: 5, windowMs: 60 * minute },
    export: { limit: 20, windowMs: 15 * minute },
    live: { limit: 30, windowMs: minute },
    signIn: { limit: 10, windowMs: 15 * minute },
    signInName: { limit: 10, windowMs: 15 * minute },
  })
})

test('by default the real limits apply', async () => {
  const response = await request(await newApp())
    .get('/api/settings')
    .expect(200)
  expect(response.headers['ratelimit-policy']).toMatch(new RegExp(`^"general"; q=${rateLimitRules.general.limit}; w=60;`))
})

describe('stricter groups, with the real numbers', () => {
  test('exports: both limits on the answer, then 429 while the rest still works', async () => {
    const app = await newApp()
    const urls = ['/api/export.json', '/api/export.csv', '/api/export-diary.csv']
    const first = await request(app).get(urls[0]).expect(200)
    expect(first.headers.ratelimit).toMatch(/^"general"; r=\d+; t=\d+, "export"; r=\d+; t=\d+$/)
    for (let i = 1; i < rateLimitRules.export.limit; i++)
      await request(app)
        .get(urls[i % 3])
        .expect(200)
    expect((await request(app).get('/api/export-diary.csv').expect(429)).body).toEqual({ error: 'Too many requests. Try again in 15 minutes.' })
    await request(app).get('/API/Export.json').expect(429) // Express would answer it: the limit doesn't care about case either
    await request(app).get('/api/settings').expect(200)
  })

  test('the OpenNutriTracker import: dry runs and imports, refused ones too', async () => {
    const app = await newApp()
    for (let i = 0; i < rateLimitRules.ontImport.limit; i++)
      await request(app)
        .post(`/api/import/ont${i % 2 ? '?dryRun=1' : ''}`)
        .set('Content-Type', 'text/plain')
        .set('X-Pumpernickel', '1')
        .send('x')
        .expect(400)
    await request(app).post('/api/import/ont?dryRun=1').set('Content-Type', 'application/zip').set('X-Pumpernickel', '1').send(Buffer.from('PK')).expect(429)
  })

  test('starting the food import, but not asking for its state (the page polls it)', async () => {
    const app = await newApp()
    for (let i = 0; i < rateLimitRules.foodImport.limit; i++) await request(app).post('/api/foods/import').send({}).expect(409) // off in tests
    expect((await request(app).post('/api/foods/import').send({}).expect(429)).body.error).toMatch(/^Too many requests/)
    for (let i = 0; i < 20; i++) await request(app).get('/api/foods/import').expect(200)
  })

  test('calls to other servers: barcode lookup, other countries, a product by id and the ntfy test share one', async () => {
    const app = (await testApp({ fetch: (async () => Response.error()) as typeof fetch })).app
    const urls = ['/api/foods/barcode/x', '/api/foods/search-other?q=a', '/api/foods/ref/off:x']
    for (let i = 0; i < rateLimitRules.live.limit - 1; i++) await request(app).get(urls[i % 3])
    await request(app).post('/api/reminders/test').send({})
    await request(app).get('/api/foods/barcode/4000000000000').expect(429)
    await request(app).post('/api/reminders/test').send({}).expect(429)
    await request(app).get('/api/foods/search?q=apfel').expect(200) // the search in foods.db isn't one of them
  })
})

describe('who a client is', () => {
  const from = (app: Awaited<ReturnType<typeof newApp>>, address: string) => request(app).get('/api/settings').set('X-Forwarded-For', address)

  test('with TRUST_PROXY (here 1 proxy) each client behind the proxy has its own limit', async () => {
    const app = await generalLimit(2, { trustProxy: 1 })
    await from(app, '203.0.113.1').expect(200)
    await from(app, '203.0.113.1').expect(200)
    await from(app, '203.0.113.1').expect(429)
    await from(app, '203.0.113.2').expect(200)
    await from(app, '198.51.100.7, 203.0.113.2').expect(200) // only the entry the proxy added counts: still .2
    await from(app, '198.51.100.8, 203.0.113.2').expect(429)
  })

  test('without it everyone behind a proxy is one client, and express-rate-limit logs nothing about it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const app = await generalLimit(2)
      await from(app, '203.0.113.1').expect(200)
      await from(app, '203.0.113.2').set('Forwarded', 'for=203.0.113.2').expect(200)
      await from(app, '203.0.113.3').expect(429)
      const trusting = await generalLimit(5, { trustProxy: true })
      await from(trusting, '203.0.113.1').expect(200)
      await from(await newApp({ trustProxy: 'loopback' }), '203.0.113.1').expect(200)
      expect(error).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalled()
    } finally {
      error.mockRestore()
      warn.mockRestore()
    }
  })
})

test('RATE_LIMIT: on by default, off, or every limit times a number; a typo stops the start', async () => {
  expect([undefined, '', ' on ', 'ON'].map(rateLimitScale)).toEqual([1, 1, 1, 1])
  expect(rateLimitScale('off')).toBe(0)
  expect(rateLimitScale('2')).toBe(2)
  expect(rateLimitScale('0.5')).toBe(0.5)
  for (const typo of ['0', '-1', 'of', 'yes']) expect(() => rateLimitScale(typo)).toThrow(/^RATE_LIMIT must be off, on or a number above 0/)

  const off = await generalLimit(2, { rateLimit: { scale: 0 } })
  for (let i = 0; i < 10; i++) expect((await request(off).get('/api/settings').expect(200)).headers.ratelimit).toBeUndefined()
  const twice = await generalLimit(2, { rateLimit: { scale: 2 } })
  for (let i = 0; i < 4; i++) await request(twice).get('/api/settings').expect(200)
  await request(twice).get('/api/settings').expect(429)
})

test('TRUST_PROXY: true/false, a number of proxies, or addresses Express understands; a typo stops the start', () => {
  expect([undefined, '', 'false', 'FALSE'].map(trustProxySetting)).toEqual([false, false, false, false])
  expect(trustProxySetting('true')).toBe(true)
  expect(trustProxySetting(' 2 ')).toBe(2)
  expect(trustProxySetting('loopback, 172.16.0.0/12')).toBe('loopback, 172.16.0.0/12')
  expect(() => trustProxySetting('caddy')).toThrow(/^TRUST_PROXY must be true, false, a number of proxies/)
})
