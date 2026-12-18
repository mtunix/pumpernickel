import { createServer, request, Agent, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createShutdown } from './shutdown.ts'

// A real HTTP server: /slow answers after `slowMs`, anything else at once.
const listen = async (slowMs: number) => {
  const server = createServer((req, res) => {
    if (req.url === '/slow') setTimeout(() => res.end('slow done'), slowMs)
    else res.end('ok')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}
const get = (server: Server | number, path: string, agent?: Agent) =>
  new Promise<string>((resolve, reject) => {
    const port = typeof server === 'number' ? server : (server.address() as AddressInfo).port
    request({ host: '127.0.0.1', port, path, agent }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve(body))
      res.on('error', reject)
    })
      .on('error', reject)
      .end()
  })

const setup = (server: Server, options: { graceMs?: number; deadlineMs?: number; closeDatabase?: () => Promise<void> } = {}) => {
  const events: string[] = []
  let exited!: (code: number) => void
  const exit = new Promise<number>((resolve) => (exited = resolve))
  const shutdown = createShutdown({
    server,
    closeDatabase:
      options.closeDatabase ??
      (async () => {
        events.push('database closed')
      }),
    log: (message) => events.push(message),
    exit: (code) => {
      events.push(`exit ${code}`)
      exited(code)
    },
    graceMs: options.graceMs,
    deadlineMs: options.deadlineMs,
  })
  return { events, exit, shutdown }
}

test('a request under way is answered, an idle keep-alive connection does not hold it up, then the database closes and it exits 0', async () => {
  const server = await listen(300)
  const agent = new Agent({ keepAlive: true })
  expect(await get(server, '/', agent)).toBe('ok') // leaves an idle keep-alive connection
  const { events, exit, shutdown } = setup(server)
  const slow = get(server, '/slow')
  await new Promise((resolve) => setTimeout(resolve, 50)) // the request has arrived
  shutdown('SIGTERM')
  expect(await slow).toBe('slow done')
  expect(await exit).toBe(0)
  expect(events).toEqual([
    'SIGTERM: stopping (requests under way are finished first).',
    'database closed',
    'pumpernickel stopped',
    'exit 0',
  ])
  agent.destroy()
})

test('no new connections once it stops', async () => {
  const server = await listen(300)
  const { port } = server.address() as AddressInfo // null once it is closed
  const { exit, shutdown } = setup(server)
  const slow = get(server, '/slow')
  await new Promise((resolve) => setTimeout(resolve, 50))
  shutdown('SIGTERM')
  await expect(get(port, '/')).rejects.toThrow(/ECONNREFUSED/)
  await slow
  await exit
})

test('a request that takes longer than the grace time is cut off, and the database still closes', async () => {
  const server = await listen(10_000)
  const { events, exit, shutdown } = setup(server, { graceMs: 100 })
  const slow = get(server, '/slow')
  await new Promise((resolve) => setTimeout(resolve, 50))
  shutdown('SIGTERM')
  await expect(slow).rejects.toThrow()
  expect(await exit).toBe(0)
  expect(events).toContain('database closed')
})

test('a second signal ends it at once, with 1', async () => {
  const server = await listen(10_000)
  const { events, exit, shutdown } = setup(server)
  const slow = get(server, '/slow').catch(() => 'cut off')
  await new Promise((resolve) => setTimeout(resolve, 50))
  shutdown('SIGINT')
  shutdown('SIGINT')
  expect(await exit).toBe(1)
  expect(events).toEqual(['SIGINT: stopping (requests under way are finished first).', 'SIGINT again: stopping now.', 'exit 1'])
  server.closeAllConnections()
  await slow
})

test('a database that does not close: exit 1 at the deadline; one that fails to: exit 1 with the reason', async () => {
  const hanging = setup(await listen(0), { deadlineMs: 100, closeDatabase: () => new Promise<void>(() => {}) })
  hanging.shutdown('SIGTERM')
  expect(await hanging.exit).toBe(1)
  expect(hanging.events).toContain('Not stopped after 0.1 s: stopping now.')

  const failing = setup(await listen(0), { closeDatabase: async () => Promise.reject(new Error('disk gone')) })
  failing.shutdown('SIGTERM')
  expect(await failing.exit).toBe(1)
  expect(failing.events).toContain('The database could not be closed: disk gone')
})
