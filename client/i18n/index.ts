// Language & format: the `language` setting (More → Settings, the first question of the setup) decides the texts
// (English or German) and how numbers, dates and times are written (server/locale.ts). 'auto' follows the browser.
// Like the units (units.ts) it is loaded once per start (app-settings.ts) and kept in localStorage, as the person's own
// and as the device's last (the sign-in page's: person.ts), so the first render after a start, also offline, is
// already in the right language.
//
// The texts: en/ is the source of truth, one file per page or feature, put together in en/index.ts; de/ has the same
// shape (typed as Messages, so tsc fails when a German text is missing). Components use `const t = useT()` and
// `t.settings.title`; code outside components getT(). A new language: copy en/ to xx/, type it as Messages, add it
// to `messages` below and to server/locale.ts (and the server's own words, server/i18n/).
import { useSyncExternalStore } from 'react'
import {
  isLanguageSetting,
  type Language,
  languageOf,
  type LanguageSetting,
  type Locale,
  localeFromLanguages,
  setLocaleSource,
} from '../../server/locale.ts'
import { getPersonal, setPersonal, storage } from '../person.ts'
import { de } from './de/index.ts'
import { en, type Messages } from './en/index.ts'

export type { Language, LanguageSetting, Locale, Messages }
export { isLanguageSetting }

export const messages: Record<Language, Messages> = { en, de }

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
setLocaleSource(() => locale) // formatNumber and shared server code (server/i18n) follow the app's setting
markDocument()

/** <html lang>, so the browser reads and hyphenates the page in its language. */
function markDocument() {
  if (typeof document !== 'undefined') document.documentElement.lang = locale
}

/** The setting as chosen ('auto' included). */
export const getLanguageSetting = () => setting

/** The locale now (the setting, 'auto' resolved): for Intl. */
export const getLocale = () => locale

/** The texts now, for code outside components (components use useT, which renders again on a change). */
export const getT = (): Messages => messages[languageOf(locale)]

/** Shows the app in this language from now on (and after the next start). Saving it is the caller's (PUT /api/settings). */
export function setLanguage(next: LanguageSetting) {
  setPersonal(storageKey, next)
  storage.set(storageKey, next)
  const nextLocale = resolve(next)
  if (next === setting && nextLocale === locale) return
  setting = next
  locale = nextLocale
  markDocument()
  for (const onChange of changed) onChange()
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
export const useT = (): Messages => messages[languageOf(useLocale())]
