import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto' // the offline queue and food data (client/offline/) keep their data in IndexedDB
import { settleRequests } from './test-requests.ts'

// jsdom has no ResizeObserver; Radix (e.g. a Switch inside a form) measures elements with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Answers still on their way when a test ends must not reach a page after the test file's DOM is gone.
afterEach(settleRequests)
