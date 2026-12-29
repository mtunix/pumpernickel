import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto' // the offline queue and food data (client/offline/) keep their data in IndexedDB
import { configure } from '@testing-library/react'
import { setDatabasePerson } from '../offline/idb.ts'
import { resetShown, shownPerson } from '../offline/person-data.ts'
import { resetQueue } from '../offline/queue.ts'
import { activePerson, forgetKept, setActivePerson } from '../common/person.ts'
import { settleRequests } from './test-requests.ts'
import { loadLanguage, setLanguage } from '../i18n/index.ts'
import { setUnits } from '../common/units.ts'
import { setThemeId } from '../common/theme.ts'
import { defaultThemeId } from '../../shared/theme.ts'
import { setRest, setRestTimer } from '../training/rest-state.ts'
import { setWaistEvery } from '../body/waist-setting.ts'
import { defaultRestTimer } from '../../shared/training/rest.ts'
import { defaultWaistEvery } from '../../shared/waist.ts'

// The offline queue and food data are a person's (offline/idb.ts): the tests that render pages without signing in keep
// theirs in one database of a stand-in person. Nobody is the active person (common/person.ts) there, so no request says
// whose data it is for (X-Pumpernickel-Person); the tests of signing in (accounts/account.test.tsx) set it as the app
// does.
setDatabasePerson('tests')
afterEach(async () => {
  if (activePerson() === null && shownPerson() === undefined) return
  // a test showed a person, or nobody (showTestPerson, the sign-in tests): as at the start again, with the stand-in's
  // queue, sending
  setActivePerson(null)
  resetShown()
  setDatabasePerson('tests')
  await resetQueue({ keepSaved: true })
})

// findBy…/waitFor give up after 1 s by default: too little on a busy machine or a Raspberry Pi (the image's test stage runs the tests).
configure({ asyncUtilTimeout: 5000 })

// jsdom has no ResizeObserver; Radix (e.g. a Switch inside a form) measures elements with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// What the modules keep in memory of the person shown (what is typed in Profile & targets, the answers read, the
// changes whose saved copies are to be read again) is a test's own: the next one starts without.
afterEach(forgetKept)

// Answers still on their way when a test ends must not reach a page after the test file's DOM is gone.
afterEach(settleRequests)

// The app keeps the open page in the URL (app/router.ts): each test starts on Today.
afterEach(() => window.history.replaceState(null, '', '/'))

// The unit system is kept app-wide (common/units.ts): each test starts metric, as a new install does.
afterEach(() => setUnits('metric'))

// So is the colour theme (common/theme.ts): each test starts with the default, as a new install does.
afterEach(() => setThemeId(defaultThemeId))

// And the rest timer (training/rest-state.ts): none under way, its setting as on a new install.
afterEach(() => {
  setRest(null)
  setRestTimer(defaultRestTimer)
})

// And how often the waist is asked for (body/waist-setting.ts): as on a new install.
afterEach(() => setWaistEvery(defaultWaistEvery))

// The language & format is kept app-wide (i18n/): tests run in en-GB (they look for the English texts and en-GB
// numbers and dates), whatever the machine's language. The browser says en-GB, so 'auto' (a new install, and what
// the test API answers) is en-GB too; a test may switch either, this sets them back.
const browserLanguages = (languages: string[]) => Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true })
browserLanguages(['en-GB', 'en'])
setLanguage('auto')
// The app loads a language's texts when first shown (a moment later); the tests have German at once, so a test that
// switches to it sees it right away (i18n/loading.test.ts: the loading itself).
await loadLanguage('de')
afterEach(() => {
  browserLanguages(['en-GB', 'en'])
  setLanguage('auto')
})
