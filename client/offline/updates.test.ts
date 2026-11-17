import { registerServiceWorker } from './updates.ts'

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
