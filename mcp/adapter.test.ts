// The MCP adapter (adapter.ts, tools.ts, api.ts) with a fake fetch at its edge, through the SDK's client over an
// in-memory transport: each tool's request (method, path, query, body, the token), what the tools answer, a server's
// refusal as a tool error, which tools a token's scope gets, and what stops the start. That the requests are the ones
// the real routes take is pinned once, by the join test in server.test.ts.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createAdapter } from './adapter.ts'

const token = 'pn_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const base = 'http://pi.test:3003'

type Sent = { method: string; url: string; headers: Record<string, string>; body: unknown }
type Answer = { status?: number; body?: unknown; text?: string }

/** A fetch that records what is sent and answers with answer (default: 200 and {}); /api/me/token is a write token's. */
function fakeFetch(answer: (sent: Sent) => Answer | undefined = () => undefined) {
  const sent: Sent[] = []
  const fake = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const one = {
      method: init.method ?? 'GET',
      url: String(input),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    }
    sent.push(one)
    const fallback: Answer = one.url.endsWith('/api/me/token')
      ? { body: { id: 't1', name: 'Claude', scope: 'write', createdAt: '', expiresAt: null } }
      : { body: {} }
    const { status = 200, body, text } = answer(one) ?? fallback
    return new Response(status === 204 ? null : (text ?? JSON.stringify(body)), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch
  return { sent, fetch: fake }
}

/** The adapter for env, started and connected to a client. */
async function connect(env: Record<string, string | undefined>, fetch: typeof globalThis.fetch) {
  const server = await createAdapter(env, fetch)
  const client = new Client({ name: 'test', version: '1' })
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  onTestFinished(() => client.close())
  return client
}

const text = (result: Awaited<ReturnType<Client['callTool']>>) => (result.content as { type: string; text: string }[])[0].text

const food = {
  foodId: 122,
  name: 'Soja Protein Crispies',
  unit: 'g',
  nutrients: { kcal: 380, protein: 58, carbs: 20, sugar: 2, fat: 5, saturatedFat: 1, fibre: 4, salt: 1 },
}

// [tool, arguments, method, path (after the base URL, with its query), body sent]
const requests: [string, Record<string, unknown>, string, string, unknown][] = [
  ['whoami', {}, 'GET', '/api/me', undefined],
  ['search_foods', { query: 'Hafer & Soja', limit: 5 }, 'GET', '/api/foods/search?q=Hafer+%26+Soja&limit=5', undefined],
  ['search_foods', { query: 'Hafer' }, 'GET', '/api/foods/search?q=Hafer', undefined],
  ['get_food', { id: 121 }, 'GET', '/api/your-foods/121', undefined],
  ['update_food', { id: 121, name: 'Mini Hafer', favourite: true }, 'PUT', '/api/your-foods/121', { name: 'Mini Hafer', favourite: true }],
  ['archive_food', { id: 121 }, 'DELETE', '/api/your-foods/121', undefined],
  [
    'create_food',
    { name: 'Soja Natur', brand: 'Edeka Bio', unit: 'ml', nutrients: { kcal: 39, protein: 3.8 }, portions: [{ name: 'Glas', amount: 200 }] },
    'POST',
    '/api/your-foods',
    { name: 'Soja Natur', brand: 'Edeka Bio', unit: 'ml', nutrients: { kcal: 39, protein: 3.8 }, portions: [{ name: 'Glas', amount: 200 }] },
  ],
  ['list_recipes', {}, 'GET', '/api/recipes', undefined],
  ['list_recipes', { query: 'Hafer', archived: true }, 'GET', '/api/recipes?q=Hafer&archived=1', undefined],
  ['get_recipe', { id: 7 }, 'GET', '/api/recipes/7', undefined],
  [
    'create_recipe',
    {
      name: 'Mini Hafer Frühstück',
      servings: 1,
      ingredients: [
        { foodId: 53, amount: 100 },
        { refId: 'bls:C133000', portionName: 'Scheibe', portionCount: 2 },
      ],
    },
    'POST',
    '/api/recipes',
    {
      name: 'Mini Hafer Frühstück',
      servings: 1,
      ingredients: [
        { foodId: 53, amount: 100 },
        { refId: 'bls:C133000', portionName: 'Scheibe', portionCount: 2 },
      ],
    },
  ],
  [
    'update_recipe',
    { id: 7, cookedWeight: null, ingredients: [{ foodId: 41, amount: 30 }] },
    'PUT',
    '/api/recipes/7',
    { cookedWeight: null, ingredients: [{ foodId: 41, amount: 30 }] },
  ],
  ['get_day', { date: '2026-12-20' }, 'GET', '/api/days/2026-12-20/diary', undefined],
  [
    'log_food',
    { date: '2026-12-20', meal: 'breakfast', foodId: 7, portionName: 'Portion', portionCount: 1 },
    'POST',
    '/api/days/2026-12-20/diary',
    { meal: 'breakfast', foodId: 7, portionName: 'Portion', portionCount: 1 },
  ],
  [
    'log_food',
    { date: '2026-12-21', meal: 'snacks', refId: 'off:4001', amount: 30 },
    'POST',
    '/api/days/2026-12-21/diary',
    { meal: 'snacks', refId: 'off:4001', amount: 30 },
  ],
  ['update_entry', { id: 3, meal: 'lunch', amount: 150 }, 'PUT', '/api/diary/3', { meal: 'lunch', amount: 150 }],
  ['delete_entry', { id: 3 }, 'DELETE', '/api/diary/3', undefined],
]

test.each(requests)('%s %j sends %s %s with the token', async (name, args, method, path, body) => {
  const { sent, fetch } = fakeFetch()
  const client = await connect({ PUMPERNICKEL_URL: `${base}/`, PUMPERNICKEL_TOKEN: token }, fetch)
  sent.length = 0 // the start's GET /api/me/token
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError).toBeFalsy()
  expect(sent.map(({ method, url, body }) => ({ method, url, body }))).toEqual([{ method, url: `${base}${path}`, body }])
  const [{ headers }] = sent
  expect(headers.authorization).toBe(`Bearer ${token}`)
  // A change says it is one (the server's check of a change: JSON, or X-Pumpernickel: 1 for one without a body).
  if (method !== 'GET') expect(headers['x-pumpernickel']).toBe('1')
  if (body !== undefined) expect(headers['content-type']).toBe('application/json')
})

test('update_food changes only the nutrients given: the others are sent as the food has them', async () => {
  const { sent, fetch } = fakeFetch(({ method }) => (method === 'GET' ? { body: food } : { body: { ...food, nutrients: { ...food.nutrients, protein: 56 } } }))
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  await client.callTool({ name: 'update_food', arguments: { id: 122, nutrients: { protein: 56, salt: null } } })
  expect(sent.map(({ method, url, body }) => ({ method, url, body }))).toEqual([
    { method: 'GET', url: `${base}/api/your-foods/122`, body: undefined },
    {
      method: 'PUT',
      url: `${base}/api/your-foods/122`,
      body: { nutrients: { kcal: 380, protein: 56, carbs: 20, sugar: 2, fat: 5, saturatedFat: 1, fibre: 4, salt: null } },
    },
  ])
})

test('a tool answers with what the server answered; a deletion says what happened', async () => {
  const { fetch } = fakeFetch(({ method, url }) =>
    url.endsWith('/api/diary/3') || (method === 'DELETE' && url.endsWith('/121'))
      ? { status: 204 }
      : method === 'DELETE'
        ? { body: { archived: true } }
        : { body: food },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  expect(JSON.parse(text(await client.callTool({ name: 'get_food', arguments: { id: 122 } })))).toEqual(food)
  expect(JSON.parse(text(await client.callTool({ name: 'archive_food', arguments: { id: 122 } })))).toEqual({ archived: true })
  expect(JSON.parse(text(await client.callTool({ name: 'archive_food', arguments: { id: 121 } })))).toEqual({ deleted: true })
  expect(JSON.parse(text(await client.callTool({ name: 'delete_entry', arguments: { id: 3 } })))).toEqual({ deleted: true })
})

test('a refusal of the server is a tool error with its status and message', async () => {
  const { fetch } = fakeFetch(({ url }) =>
    url.endsWith('/api/recipes') ? { status: 400, body: { error: 'Add at least one ingredient.' } } : { status: 502, text: '<html>Bad Gateway</html>' },
  )
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const refused = await client.callTool({ name: 'create_recipe', arguments: { name: 'Nothing', ingredients: [] } })
  expect(refused.isError).toBe(true)
  expect(text(refused)).toBe('Pumpernickel answered 400: Add at least one ingredient.')
  const proxy = await client.callTool({ name: 'get_day', arguments: { date: '2026-12-20' } })
  expect(proxy.isError).toBe(true)
  expect(text(proxy)).toBe('Pumpernickel answered 502: <html>Bad Gateway</html>')
})

test('an answer that is not JSON (another server, a proxy’s page) is a tool error that shows it', async () => {
  const { fetch } = fakeFetch(() => ({ text: '<!doctype html><title>Pumpernickel</title>' }))
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const result = await client.callTool({ name: 'whoami', arguments: {} })
  expect(result.isError).toBe(true)
  expect(text(result)).toBe('Pumpernickel answered 200, but not with JSON: <!doctype html><title>Pumpernickel</title>')
})

test('a server that cannot be reached is a tool error that says so', async () => {
  const fetch = (async () => {
    throw new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED 100.64.0.1:3003') })
  }) as typeof globalThis.fetch
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  const result = await client.callTool({ name: 'whoami', arguments: {} })
  expect(result.isError).toBe(true)
  expect(text(result)).toBe(`Could not reach Pumpernickel at ${base}: connect ECONNREFUSED 100.64.0.1:3003`)
})

test('arguments a route cannot take are refused before anything is sent', async () => {
  const { sent, fetch } = fakeFetch()
  const client = await connect({ PUMPERNICKEL_URL: base }, fetch)
  for (const [name, args] of [
    ['get_day', { date: '20.12.2026' }],
    ['get_day', { date: '2026-12-20/../../me' }],
    ['get_food', { id: '121/../122' }],
    ['log_food', { date: '2026-12-20', meal: 'brunch', foodId: 7, amount: 100 }],
    ['create_food', { name: 'Typo', unit: 'g', nutrients: { kcal: 100 }, food_id: 3 }],
  ] as const) {
    const result = await client.callTool({ name, arguments: args })
    expect(result.isError, `${name} ${JSON.stringify(args)}`).toBe(true)
  }
  expect(sent).toEqual([])
})

const readers = ['whoami', 'search_foods', 'get_food', 'list_recipes', 'get_recipe', 'get_day']
const writers = ['update_food', 'archive_food', 'create_food', 'create_recipe', 'update_recipe', 'log_food', 'update_entry', 'delete_entry']

test('a read token gets only the reading tools; a write token, and no token, every tool', async () => {
  const toolsFor = async (scope: string | null) => {
    const { sent, fetch } = fakeFetch(({ url }) => (url.endsWith('/api/me/token') ? { body: { id: 't1', name: 'Claude', scope } } : undefined))
    const client = await connect({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: scope === null ? undefined : token }, fetch)
    const { tools } = await client.listTools()
    return { names: tools.map((tool) => tool.name).sort(), sent: sent.map(({ method, url }) => `${method} ${url}`) }
  }
  expect(await toolsFor('read')).toEqual({ names: [...readers].sort(), sent: [`GET ${base}/api/me/token`] })
  expect(await toolsFor('write')).toEqual({ names: [...readers, ...writers].sort(), sent: [`GET ${base}/api/me/token`] })
  expect(await toolsFor(null)).toEqual({ names: [...readers, ...writers].sort(), sent: [] })
})

test('a token the server refuses stops the start, with a message that names it but never shows it', async () => {
  const { fetch } = fakeFetch(() => ({ status: 401, body: { error: 'This API token is not valid: it is wrong, revoked or expired.', reason: 'token' } }))
  const start = createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, fetch)
  await expect(start).rejects.toThrow(
    `PUMPERNICKEL_TOKEN was refused by ${base} (401: This API token is not valid: it is wrong, revoked or expired.). ` +
      'Make a new token (node server/cli.ts api-token …) and set it.',
  )
  await expect(start).rejects.not.toThrow(token)
})

test('a token a server takes none of, or one not reached, stops the start, saying why', async () => {
  const { fetch } = fakeFetch(() => ({ status: 404, body: { error: 'No API token was sent.' } }))
  await expect(createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, fetch)).rejects.toThrow(
    `${base} takes no API tokens (GET /api/me/token answered 404: No API token was sent.): it runs with AUTH=none or header, or is older. ` +
      'With AUTH=none, leave PUMPERNICKEL_TOKEN out.',
  )
  const unreachable = (async () => {
    throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND pi.test') })
  }) as typeof globalThis.fetch
  await expect(createAdapter({ PUMPERNICKEL_URL: base, PUMPERNICKEL_TOKEN: token }, unreachable)).rejects.toThrow(
    `Could not ask ${base} what PUMPERNICKEL_TOKEN may do: Could not reach Pumpernickel at ${base}: getaddrinfo ENOTFOUND pi.test`,
  )
})

test('a PUMPERNICKEL_URL that is no http or https address stops the start', async () => {
  const { sent, fetch } = fakeFetch()
  for (const url of ['pi.test:3003', 'ftp://pi.test', 'http://'])
    await expect(createAdapter({ PUMPERNICKEL_URL: url }, fetch), url).rejects.toThrow(
      `PUMPERNICKEL_URL must be the address you open Pumpernickel at, e.g. https://pumpernickel.example.com, not "${url}".`,
    )
  expect(sent).toEqual([])
})
