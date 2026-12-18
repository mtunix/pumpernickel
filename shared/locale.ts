// Language & format: the `language` setting (a person's, user_settings; GET/PUT /api/settings) decides both the texts (English or
// German) and how numbers, dates and times are written (Intl with that locale). 'auto' is the browser's language on
// the client and the request's Accept-Language on the server (else en-GB). Pure and shared: the client keeps the
// setting app-wide (client/i18n/), the server per request (server/settings/request-locale.ts); both tell this module where the
// locale now comes from, so formatNumber (units.ts) and the server's messages (i18n/) follow it. (Both can run in one
// process: the client's tests talk to the real API.)

export const languageSettings = ['auto', 'en-GB', 'en-US', 'de-DE'] as const
export type LanguageSetting = (typeof languageSettings)[number]

/** A locale the app is written and formatted in. */
export type Locale = Exclude<LanguageSetting, 'auto'>
export const locales: Locale[] = ['en-GB', 'en-US', 'de-DE']

/** The language of the texts: English for en-GB and en-US, German for de-DE. */
export type Language = 'en' | 'de'
export const languageOf = (locale: Locale): Language => (locale === 'de-DE' ? 'de' : 'en')

export const isLanguageSetting = (value: unknown): value is LanguageSetting => languageSettings.includes(value as LanguageSetting)

/**
 * The locale for a list of preferred languages, most wanted first (navigator.languages, Accept-Language): the first
 * one the app has decides. Any German (de, de-AT, de-CH) → de-DE, en-US → en-US, other English → en-GB; none of
 * them → en-GB.
 */
export function localeFromLanguages(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const lower = tag.trim().toLowerCase()
    if (lower === 'de' || lower.startsWith('de-')) return 'de-DE'
    if (lower === 'en-us') return 'en-US'
    if (lower === 'en' || lower.startsWith('en-')) return 'en-GB'
  }
  return 'en-GB'
}

/** The languages of an Accept-Language header, most wanted first ("de-DE,de;q=0.9,en;q=0.8" → de-DE, de, en). */
export function acceptedLanguages(header: string | undefined): string[] {
  if (!header) return []
  return header
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      return { tag: tag.trim(), q: q ? Number(q.slice(2)) : 1, index }
    })
    .filter(({ tag, q }) => tag && tag !== '*' && Number.isFinite(q) && q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map(({ tag }) => tag)
}

let source: () => Locale = () => 'en-GB'
let scoped: () => Locale | undefined = () => undefined

/**
 * The locale now: the request's while the server answers one, else the app's setting (client) or en-GB (server
 * without a request).
 */
export const currentLocale = () => scoped() ?? source()

/** Where currentLocale comes from on the client: the setting (client/i18n). */
export function setLocaleSource(get: () => Locale) {
  source = get
}

/** The locale of the request being answered, if any (server/settings/request-locale.ts); it comes before the source. */
export function setScopedLocale(get: () => Locale | undefined) {
  scoped = get
}
