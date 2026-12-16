// The locale of the server's answers (locale.ts): the stored `language` setting, or with 'auto' the request's
// Accept-Language (the client sends the locale it shows), else en-GB. Kept per request in an AsyncLocalStorage, so
// any message made while answering (deep in a module, t() of i18n/) is in that language without passing it around.
// Work without a request (the reminders' ntfy messages) runs withLocale(storedLocale(db)).
import { AsyncLocalStorage } from 'node:async_hooks'
import type { NextFunction, Request, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { acceptedLanguages, type Locale, localeFromLanguages, setScopedLocale } from './locale.ts'
import { languageSettingOf } from './settings.ts'

const requestLocale = new AsyncLocalStorage<Locale>()

setScopedLocale(() => requestLocale.getStore())

/** Runs fn (and what it awaits) in this locale. */
export const withLocale = <T>(locale: Locale, fn: () => T): T => requestLocale.run(locale, fn)

/** The stored language, 'auto' as en-GB: for messages without a request (ntfy). */
export function storedLocale(db: DatabaseSync): Locale {
  const setting = languageSettingOf(db)
  return setting === 'auto' ? 'en-GB' : setting
}

/** The locale of an answer to this request. */
export function localeOf(db: DatabaseSync, req: Request): Locale {
  const setting = languageSettingOf(db)
  if (setting !== 'auto') return setting
  return localeFromLanguages(acceptedLanguages(req.get('Accept-Language')))
}

/** Express middleware: the rest of the request runs in its locale (after express.json, so next() runs it directly). */
export const localeMiddleware = (db: DatabaseSync) => (req: Request, _res: Response, next: NextFunction) =>
  withLocale(localeOf(db, req), next)
