import { getStatus, setStatus } from './status.ts'
import { applyUpdate, registerServiceWorker } from './updates.ts'

/** A fake navigator.serviceWorker: no controller at first (a first visit), events fired by hand. */
function fakeContainer() {
  const listeners = new Map<string, () => void>()
  const container = {
    controller: null as object | null,
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
    register: vi.fn(async () => ({ waiting: null, addEventListener: () => {}, update: async () => {} })),
    takeOver(worker: object) {
      container.controller = worker
      listeners.get('controllerchange')!()
    },
  }
  return container
}

test('the first worker taking over needs no reload; a newer one later in the same session reloads the page', async () => {
  const container = fakeContainer()
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: container })
  const reload = vi.fn()
  vi.stubGlobal('location', { ...location, reload })
  registerServiceWorker()
  await container.register.mock.results[0].value

  container.takeOver({ version: 1 }) // clients.claim() of the first install
  expect(reload).not.toHaveBeenCalled()
  container.takeOver({ version: 2 }) // "Reload" on "A new version of the app is ready"
  expect(reload).toHaveBeenCalledTimes(1)
})

test('a version that waits at the launch takes over unless another page is in view; then "Reload" shows', async () => {
  vi.useFakeTimers()
  onTestFinished(() => void vi.useRealTimers())
  const container = fakeContainer()
  container.controller = { version: 1 }
  const waiting = { postMessage: vi.fn() }
  container.register.mockResolvedValue({ waiting, addEventListener: () => {}, update: async () => {} } as never)
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: container })
  setStatus({ updateReady: false })
  registerServiceWorker()
  await vi.advanceTimersByTimeAsync(0)
  expect(waiting.postMessage).toHaveBeenCalledWith('skipWaitingUnseen')
  expect(getStatus().updateReady).toBe(false)
  await vi.advanceTimersByTimeAsync(3000)
  expect(getStatus().updateReady).toBe(true)
  applyUpdate()
  expect(waiting.postMessage).toHaveBeenLastCalledWith('skipWaiting')
})

/** A worker being installed, whose state is changed by hand. */
function fakeWorker() {
  let tell = () => {}
  const worker = {
    state: 'installing',
    postMessage: vi.fn(),
    addEventListener: (_type: string, listener: () => void) => (tell = listener),
    become(state: string) {
      worker.state = state
      tell()
    },
  }
  return worker
}

test('on the very first visit no new version is announced, also where the first worker takes over before it says it is installed (WebKit)', async () => {
  const container = fakeContainer()
  const first = fakeWorker()
  let found = () => {}
  const registration = {
    waiting: null,
    installing: first,
    addEventListener: (_type: string, listener: () => void) => (found = listener),
    update: async () => {},
  }
  container.register.mockResolvedValue(registration as never)
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: container })
  setStatus({ updateReady: false })
  onTestFinished(() => setStatus({ updateReady: false }))
  registerServiceWorker()
  await container.register.mock.results[0].value

  container.takeOver(first)
  first.become('installed')
  expect(getStatus().updateReady).toBe(false)

  const second = fakeWorker()
  registration.installing = second
  found()
  second.become('installed')
  expect(getStatus().updateReady).toBe(true)
})
