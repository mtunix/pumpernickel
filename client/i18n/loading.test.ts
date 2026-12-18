// Only the language shown is loaded: the German texts are a chunk of their own, fetched when German is first shown
// (or before the first render of a start in German, main.tsx). Each test imports a fresh copy of the i18n module (the
// test setup has German loaded already, so the other tests can switch to it at once).
const loaded: string[] = []

beforeEach(() => {
  loaded.length = 0
  vi.resetModules()
  vi.doMock('./de/index.ts', async (importOriginal) => {
    loaded.push('de')
    return importOriginal()
  })
})
afterEach(() => {
  vi.doUnmock('./de/index.ts')
  vi.resetModules()
})

const freshI18n = () => import('./index.ts')

test('in English the German texts are not loaded; switching to German loads them, then shows them', async () => {
  const i18n = await freshI18n()
  expect(loaded).toEqual([])
  await i18n.languageReady()
  expect(i18n.getT().app.tabs.history).toBe('History')
  expect(loaded).toEqual([])

  i18n.setLanguage('de-DE')
  expect(i18n.getLanguageSetting()).toBe('de-DE') // the choice at once (saved, the radio checked)
  await i18n.languageReady()
  expect(loaded).toEqual(['de'])
  expect(i18n.getLocale()).toBe('de-DE')
  expect(i18n.getT().app.tabs.history).toBe('Verlauf')

  i18n.setLanguage('en-GB')
  i18n.setLanguage('de-DE')
  await i18n.languageReady()
  expect(loaded).toEqual(['de']) // once
})

test('a start in German has the German texts before the first render', async () => {
  localStorage.setItem('language', 'de-DE')
  const i18n = await freshI18n()
  await i18n.languageReady()
  expect(i18n.getLocale()).toBe('de-DE')
  expect(i18n.getT().app.tabs.history).toBe('Verlauf')
})
