import { DriverException, ValidationError } from '@mikro-orm/core'
import express, { type Express } from 'express'
import request from 'supertest'
import { createApp } from '../app.ts'
import { appWithoutLogin, testDatabase, testDatabases, withoutLogin } from '../testing/test-databases.ts'
import { answerErrors } from './errors.ts'
import { sqliteConnection } from './orm.ts'

/** An app whose one route, at path, throws error; and its log. */
function failing(error: unknown, path = '/api/thing') {
  const logged: string[] = []
  const app = express()
  app.get(path, () => {
    throw error
  })
  app.use(answerErrors({ log: (line) => logged.push(line) }))
  return { app, logged }
}

const german = { 'Accept-Language': 'de-DE' }

test('a sign-in whose body is not JSON is refused, and nothing of the body is in the log', async () => {
  const { orm } = await testDatabase()
  const logged: string[] = []
  const app = createApp(orm, {}, { log: (line) => logged.push(line) })
  // (The second is one whose text JSON.parse quotes in its message.)
  for (const body of ['{"username":"ann","password":"my secret 1234",}', '{"password": secret12}']) {
    const answer = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(body)
    expect(answer.status).toBe(400)
    expect(answer.body).toEqual({ error: 'This request could not be read.' })
  }
  expect(logged).toEqual(Array(2).fill('POST /api/auth/login: 400 entity.parse.failed'))
})

describe('a request that cannot be read is refused with JSON, in the language it asks for:', () => {
  async function quietApp() {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => void vi.restoreAllMocks())
    return appWithoutLogin((await testDatabase()).orm)
  }
  const put = (app: Express, headers: Record<string, string> = {}) =>
    request(app)
      .put('/api/weights/2026-11-05')
      .set({ 'Content-Type': 'application/json', ...german, ...headers })
  const unreadable = { error: 'Diese Anfrage konnte nicht gelesen werden.' }

  test('a body too large', async () => {
    const answer = await put(await quietApp()).send(JSON.stringify({ note: 'x'.repeat(200_000) }))
    expect([answer.status, answer.body]).toEqual([413, { error: 'Das ist zu groß zum Speichern.' }])
  })

  test('a charset or an encoding the server does not know', async () => {
    const app = await quietApp()
    for (const headers of [{ 'Content-Type': 'application/json; charset=latin1' }, { 'Content-Encoding': 'zip' }] as Record<string, string>[]) {
      const answer = await put(app, headers).send('{"kg":80}')
      expect([answer.status, answer.body]).toEqual([415, unreadable])
    }
  })

  test('a % in the path that stands for nothing', async () => {
    const answer = await request(await quietApp())
      .get('/api/weight/%zz')
      .set(german)
    expect([answer.status, answer.body]).toEqual([400, unreadable])
  })
})

test('a fault is a 500 without its words; the log has the method, the path and the stack, not the query', async () => {
  const { app, logged } = failing(Object.assign(new Error('out of order'), { body: 'my secret', status: 404 }))
  const answer = await request(app).get('/api/thing?token=abc123').set(german)
  expect([answer.status, answer.body]).toEqual([500, { error: 'Auf dem Server ist etwas schiefgegangen. Mehr steht in seinem Log.' }])
  expect(logged).toHaveLength(1)
  expect(logged[0]).toMatch(/^GET \/api\/thing: Error: out of order\n +at .*errors\.test\.ts/)
  expect(logged[0]).not.toMatch(/abc123|my secret/)
})

test('a message that can quote what was sent is not in the log, only where it happened', async () => {
  const postgres = Object.assign(new Error('invalid input syntax for type integer: "my secret"'), { code: '22P02' })
  for (const error of [
    new DriverException(postgres),
    new ValidationError("Trying to set Food.name to 'my secret'"),
    new SyntaxError('"my secret" is not valid JSON'),
  ]) {
    const { app, logged } = failing(error)
    await request(app).get('/api/thing').expect(500)
    expect(logged[0]).toMatch(/^GET \/api\/thing: \w+ \(its message is left out: it can quote what was sent\)\n +at .*errors\.test\.ts/)
    expect(logged[0]).not.toContain('my secret')
  }
})

test("outside /api a fault is a line of text, without the stack or the server's paths", async () => {
  const answer = await request(failing(new Error('out of order'), '/training').app).get('/training')
  expect([answer.status, answer.type, answer.text]).toEqual([500, 'text/plain', 'Internal Server Error'])
})

test('an answer that has begun is broken off', async () => {
  const app = express()
  app.set('env', 'test') // (Express logs it itself then, but in "test")
  app.get('/api/thing', (_req, res) => {
    res.write('half')
    throw new Error('out of order')
  })
  app.use(answerErrors({ log: () => {} }))
  await expect(request(app).get('/api/thing')).rejects.toThrow('aborted')
})

test('a fault of the database is a 500 on SQLite too, not a refusal in its words', async () => {
  const { orm } = await testDatabases[0].open()
  const logged: string[] = []
  const app = createApp(orm, {}, { auth: withoutLogin, log: (line) => logged.push(line) })
  ;(await sqliteConnection(orm)).exec('ALTER TABLE weights RENAME TO gone')
  const answer = await request(app).put('/api/weights/2026-11-05').send({ kg: 80 })
  expect([answer.status, answer.body]).toEqual([500, { error: 'Something went wrong on the server. Its log says more.' }])
  expect(logged[0]).toMatch(/^PUT \/api\/weights\/2026-11-05: TableNotFoundException: no such table: weights\n +at /)
})
