// What the page and the worker say to each other (calls.ts), over a real channel.
import { answerCalls, callsTo, type Handlers, type Port, type Progress } from './calls.ts'
import { CannotStart } from './open.ts'

function channel(handlers: Promise<Pick<Handlers, 'request'>>, onProgress?: (step: Progress) => void) {
  const { port1, port2 } = new MessageChannel()
  onTestFinished(() => port1.close())
  answerCalls(port2 as unknown as Port, async (progress) => {
    progress('loading')
    progress('opening')
    return { close: async () => null, ...(await handlers) } as unknown as Handlers
  })
  return callsTo(port1 as unknown as Port, onProgress)
}
const ping = { method: 'GET', url: '/api/health', headers: {} }

test('each call gets its own answer, also those made before the worker was ready', async () => {
  let ready!: (handlers: Pick<Handlers, 'request'>) => void
  const calls = channel(new Promise((resolve) => (ready = resolve)))
  const early = calls.call('request', { ...ping, url: '/slow' })
  const second = calls.call('request', { ...ping, url: '/fast' })
  ready({
    request: async ({ url }) => {
      if (url === '/slow') await new Promise((resolve) => setTimeout(resolve, 5))
      return { status: 200, headers: {}, body: url }
    },
  })
  await calls.started
  expect([(await early).body, (await second).body]).toEqual(['/slow', '/fast'])
})

test('a call that fails is refused with its error, the next one is answered', async () => {
  let failing = true
  const calls = channel(
    Promise.resolve({
      request: async () => {
        if (failing) throw new RangeError('too far')
        return { status: 204, headers: {}, body: null }
      },
    }),
  )
  await expect(calls.call('request', ping)).rejects.toMatchObject({ name: 'RangeError', message: 'too far' })
  failing = false
  expect(await calls.call('request', ping)).toEqual({ status: 204, headers: {}, body: null })
})

test('a worker that cannot start says why, to every call', async () => {
  const calls = channel(Promise.reject(new CannotStart('held', new Error('held by another tab'))))
  const early = calls.call('request', ping)
  await expect(calls.started).rejects.toMatchObject({ name: 'CannotStart', problem: 'held' })
  await expect(early).rejects.toThrow('held by another tab')
  await expect(calls.call('request', ping)).rejects.toThrow('held by another tab')
})

test('a worker that is gone fails the calls under way', async () => {
  const calls = channel(new Promise(() => {}))
  const call = calls.call('request', ping)
  calls.stop(new Error('gone'))
  await expect(call).rejects.toThrow('gone')
  await expect(calls.started).rejects.toThrow('gone')
})

test('the page hears how far the start is', async () => {
  const steps: Progress[] = []
  await channel(Promise.resolve({ request: async () => ({ status: 200, headers: {}, body: '' }) }), (step) => steps.push(step)).started
  expect(steps).toEqual(['loading', 'opening'])
})
