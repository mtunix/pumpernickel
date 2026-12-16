import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto' // the offline queue and food data (client/offline/) keep their data in IndexedDB
import { configure } from '@testing-library/react'
import { settleRequests } from './test-requests.ts'
import { setLanguage } from './i18n/index.ts'
import { setUnits } from './units.ts'
import { setThemeId } from './theme.ts'
import { defaultThemeId } from '../server/theme.ts'

// findBy…/waitFor give up after 1 s by default: too little on a busy machine or a Raspberry Pi (the image build runs the tests).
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

// So is the colour theme (theme.ts): each test starts with the default, as a new install does.
afterEach(() => setThemeId(defaultThemeId))

// The language & format is kept app-wide (i18n/): tests run in en-GB (they look for the English texts and en-GB
// numbers and dates), whatever the machine's language. The browser says en-GB, so 'auto' (a new install, and what
// the test API answers) is en-GB too; a test may switch either, this sets them back.
const browserLanguages = (languages: string[]) =>
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true })
browserLanguages(['en-GB', 'en'])
setLanguage('auto')
afterEach(() => {
  browserLanguages(['en-GB', 'en'])
  setLanguage('auto')
})
