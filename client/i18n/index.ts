// Language & format: the `language` setting (More → Settings, the first question of the setup) decides the texts
// (English or German) and how numbers, dates and times are written (shared/locale.ts). 'auto' follows the browser.
// Like the units (common/units.ts) it is loaded once per start (app/app-settings.ts) and kept in localStorage, as the
// person's own and as the device's last (the sign-in page's: common/person.ts), so the first render after a start, also
// offline, is already in the right language.
//
// The texts: en/ is the source of truth, one file per page or feature, put together in en/index.ts; en-US takes them
// with the words it says otherwise (en/us.ts: vacation for holiday); de/ has the same shape (typed as Messages, so tsc
// fails when a German text is missing). Components use `const t = useT()` and
// `t.settings.title`; code outside components getT(). A new language: copy en/ to xx/, type it as Messages, add it
// to `loaders` below and to shared/locale.ts (and the server's own words, shared/i18n/).
//
// Only the language shown is loaded: English is in the app's first chunk (the fallback), every other language is a
// chunk of its own (a dynamic import; the service worker caches it on install, so it loads offline too). main.tsx
// waits for languageReady() before the first render; a change to a language not loaded yet shows once its texts are
// there (a moment), the setting itself at once.
import { useSyncExternalStore } from 'react'
import { isLanguageSetting, type Language, languageOf, type LanguageSetting, type Locale, localeFromLanguages, setLocaleSource } from '../../shared/locale.ts'
import { getPersonal, setPersonal, storage } from '../common/person.ts'
import { en, type Messages } from './en/index.ts'
import { enUS } from './en/us.ts'

export type { Language, LanguageSetting, Locale, Messages }
export { isLanguageSetting }

/** Each language's texts, fetched when first shown. */
const loaders: Record<Language, () => Promise<Messages>> = {
  en: async () => en,
  de: async () => (await import('./de/index.ts')).de,
}
const loaded: Partial<Record<Language, Messages>> = { en }
const loading = new Map<Language, Promise<Messages>>()

/** A language's texts, loaded once (e.g. the tests: every language's at the start, or to compare their shapes). */
export function loadLanguage(language: Language): Promise<Messages> {
  let texts = loading.get(language)
  if (!texts) {
    texts = loaders[language]().then((messages) => (loaded[language] = messages))
    texts.catch(() => loading.delete(language)) // (offline and never cached: tried again on the next change)
    loading.set(language, texts)
  }
  return texts
}

/** The locales' names in their own language, so each can be found whatever language is shown. */
export const localeNames: Record<Locale, string> = { 'en-GB': 'English (UK)', 'en-US': 'English (US)', 'de-DE': 'Deutsch' }

const storageKey = 'language'
const changed = new Set<() => void>()

/** The browser's language as a locale the app has (navigator.languages, most wanted first). */
export function browserLocale(): Locale {
  const languages = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]
  return localeFromLanguages(languages.filter(Boolean))
}

const resolve = (setting: LanguageSetting): Locale => (setting === 'auto' ? browserLocale() : setting)

/** The active person's kept on this device, else the device's last (nobody signed in), else 'auto'. */
export function storedLanguage(): LanguageSetting {
  const value = getPersonal(storageKey) ?? storage.get(storageKey)
  return isLanguageSetting(value) ? value : 'auto'
}

let setting = storedLanguage()
let locale = resolve(setting)
setLocaleSource(() => locale) // formatNumber and shared server code (shared/i18n) follow the app's setting
markDocument()
let ready = loadLanguage(languageOf(locale)).then(
  () => notify(),
  () => {}, // (couldn't be loaded: English until it is)
)

/** <html lang>, so the browser reads and hyphenates the page in its language. */
function markDocument() {
  if (typeof document !== 'undefined') document.documentElement.lang = locale
}

/** Resolves once the texts of the language chosen last (or at the start: main.tsx renders then) are shown. */
export const languageReady = () => ready

/** The setting as chosen ('auto' included). */
export const getLanguageSetting = () => setting

/** The locale now (the setting, 'auto' resolved): for Intl. */
export const getLocale = () => locale

/**
 * The texts now, for code outside components (components use useT, which renders again on a change: en-US's are an
 * object of their own, so a switch from en-GB shows its words too).
 */
export const getT = (): Messages => (locale === 'en-US' ? enUS : (loaded[languageOf(locale)] ?? en))

function notify() {
  for (const onChange of changed) onChange()
}

/**
 * Shows the app in this language from now on (and after the next start): at once when its texts are loaded, else once
 * they are (languageReady); the setting is the new one at once. Saving it is the caller's (PUT /api/settings).
 */
export function setLanguage(next: LanguageSetting) {
  setPersonal(storageKey, next)
  storage.set(storageKey, next)
  if (next !== setting) {
    setting = next
    notify()
  }
  ready = show(next)
}

async function show(next: LanguageSetting) {
  const language = languageOf(resolve(next))
  if (!loaded[language]) {
    try {
      await loadLanguage(language)
    } catch {
      return // offline and never cached: the language shown stays
    }
    if (setting !== next) return // changed again meanwhile
  }
  const nextLocale = resolve(next)
  if (nextLocale === locale) return
  locale = nextLocale
  markDocument()
  notify()
}

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => changed.delete(onChange)
}

/** The setting as chosen; the component renders again when it changes. */
export const useLanguageSetting = () => useSyncExternalStore(subscribe, getLanguageSetting)

/** The locale shown; the component renders again when it changes. */
export const useLocale = () => useSyncExternalStore(subscribe, getLocale)

/** The texts in the language shown: `const t = useT()`, then `t.today.title`. */
export const useT = (): Messages => useSyncExternalStore(subscribe, getT)
