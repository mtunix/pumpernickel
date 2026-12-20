// The adapter as Claude Code starts it: `node mcp/server.ts`, over stdio. Once against the real app (a testApp
// listening on a free port, a real token), through the recipe flow, which pins the tools' requests against the routes
// that take them; and the start without PUMPERNICKEL_URL.
import { execFile } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import request from 'supertest'
import { makeApiToken } from '../server/auth/api-tokens.ts'
import { authSettings } from '../server/auth/settings.ts'
import { firstUserId } from '../server/platform/users.ts'
import { testApp } from '../server/testing/test-databases.ts'

const root = path.join(import.meta.dirname, '..')

// Starting node and the SDK twice, and the app's requests, on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

/** No call to another server (the food routes' live lookups). */
const offline = (async () => {
  throw new Error('offline')
}) as typeof fetch

test('without PUMPERNICKEL_URL it does not start: it says why on stderr and exits with 1', async () => {
  const run = promisify(execFile)(process.execPath, ['mcp/server.ts'], { cwd: root, env: { PATH: process.env.PATH } })
  await expect(run).rejects.toMatchObject({
    code: 1,
    stdout: '',
    stderr: 'Pumpernickel MCP: PUMPERNICKEL_URL is not set: the address you open Pumpernickel at, e.g. https://pumpernickel.example.com.\n',
  })
})

test('a recipe made, read, logged and its ingredient archived, by the tools against the real app', async () => {
  const { app, orm } = await testApp({ fetch: offline }, { auth: authSettings({}) }) // AUTH=accounts: tokens work
  const { token } = await makeApiToken(orm.em.fork(), await firstUserId(orm.em.fork()), { name: 'Claude', scope: 'write' })
  const oats = await request(app)
    .post('/api/your-foods')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Haferflocken', unit: 'g', nutrients: { kcal: 370, protein: 13.5, carbs: 58.7, fat: 7 } })
    .expect(201)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())))

  const client = new Client({ name: 'test', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['mcp/server.ts'],
    cwd: root,
    env: { PUMPERNICKEL_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, PUMPERNICKEL_TOKEN: token },
    stderr: 'pipe',
  })
  let stderr = ''
  transport.stderr?.on('data', (chunk) => (stderr += chunk))
  await client.connect(transport)
  onTestFinished(() => client.close())
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args })
    const [{ text }] = result.content as { text: string }[]
    expect(result.isError, `${name}: ${text}`).toBeFalsy()
    return JSON.parse(text)
  }

  const found = await call('search_foods', { query: 'hafer' })
  expect(found.yours.map((food: { foodId: number; name: string }) => [food.foodId, food.name])).toEqual([[oats.body.foodId, 'Haferflocken']])
  const soy = await call('create_food', { name: 'Sojadrink', unit: 'ml', nutrients: { kcal: 33, protein: 3, carbs: 0.5, fat: 1.8 } })
  const made = await call('create_recipe', {
    name: 'Mini Hafer Frühstück',
    servings: 1,
    ingredients: [
      { foodId: soy.foodId, amount: 100 },
      { foodId: oats.body.foodId, amount: 20 },
    ],
  })
  // Per 100 g: the ingredients' sum ÷ their 120 g (100 ml count as 100 g) × 100: kcal (33 + 74) ÷ 1.2, protein
  // (3 + 2.7) ÷ 1.2, carbs (0.5 + 11.74) ÷ 1.2, fat (1.8 + 1.4) ÷ 1.2; sugar known by none: unknown. One portion: 120 g.
  const recipe = await call('get_recipe', { id: made.foodId })
  expect(recipe).toMatchObject({
    name: 'Mini Hafer Frühstück',
    servings: 1,
    rawWeight: 120,
    nutrients: { kcal: 89.17, protein: 4.75, carbs: 10.2, fat: 2.67, sugar: null },
    portions: [{ name: 'Portion', amount: 120 }],
  })
  await call('log_food', { date: '2026-12-20', meal: 'breakfast', foodId: made.foodId, portionName: 'Portion', portionCount: 1 })
  const day = await call('get_day', { date: '2026-12-20' })
  const breakfast = day.meals.find((meal: { key: string }) => meal.key === 'breakfast')
  expect(breakfast.entries).toMatchObject([{ name: 'Mini Hafer Frühstück', amount: 120, portionName: 'Portion', portionCount: 1 }])
  expect(day.totals).toMatchObject({ kcal: 107, protein: 5.7, carbs: 12.2, fat: 3.2 })
  // The soy drink is an ingredient: archived, not deleted.
  expect(await call('archive_food', { id: soy.foodId })).toEqual({ archived: true })
  expect(stderr).toBe('')
})
