import request from 'supertest'
import { appWithoutLogin, describeDatabases, testDatabases } from '../testing/test-databases.ts'
import { hasNul } from './json-body.ts'

describeDatabases(testDatabases)('on $name', (database) => {
  test('a NUL in a text, or in the address, is refused in words, and nothing is written', async () => {
    const { orm } = await database.open()
    const app = appWithoutLogin(orm)
    const nul = { error: "A text here has a character that can't be saved (NUL, U+0000)." }
    const food = (name: string) =>
      request(app)
        .post('/api/your-foods')
        .send({ name, unit: 'g', nutrients: { kcal: 60 } })
    for (const answer of [await food('Sk\u0000yr'), await request(app).get('/api/foods/search?q=Sk%00yr')])
      expect([answer.status, answer.body]).toEqual([400, nul])
    expect((await food('Skyr')).status).toBe(201)
  })
})

test('hasNul: the escape of the character, not a backslash and u0000 written as text', () => {
  const inJson = (value: unknown) => hasNul(Buffer.from(JSON.stringify(value)))
  expect(['\u0000', 'a\u0000b', '\\\u0000', { '\u0000': 1 }].map(inJson)).toEqual([true, true, true, true])
  expect(['a', '\\u0000', '\\\\u0000', '\u0001', 'u0000'].map(inJson)).toEqual(Array(5).fill(false))
})
