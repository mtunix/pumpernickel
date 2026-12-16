import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto' // the offline queue and food data (client/offline/) keep their data in IndexedDB
import { configure } from '@testing-library/react'
import { settleRequests } from './test-requests.ts'
import { setUnits } from './units.ts'

// findBy…/waitFor give up after 1 s by default: too little on a busy machine or the Pi (the image build runs the tests).
configure({ asyncUtilTimeout: 5000 })

// jsdom has no ResizeObserver; Radix (e.g. a Switch inside a form) measures elements with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Answers still on their way when a test ends must not reach a page after the test file's DOM is gone.
afterEach(settleRequests)

// The app keeps the open page in the URL (router.ts): each test starts on Today.
afterEach(() => window.history.replaceState(null, '', '/'))

// The unit system is kept app-wide (units.ts): each test starts metric, as a new install does.
afterEach(() => setUnits('metric'))
