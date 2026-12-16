// The locale of the server's answers (locale.ts): the stored `language` setting, or with 'auto' the request's
// Accept-Language (the client sends the locale it shows), else en-GB. Kept per request in an AsyncLocalStorage, so
// any message made while answering (deep in a module, t() of i18n/) is in that language without passing it around.
// Work without a request (the reminders' ntfy messages) runs withLocale(await storedLocale(em)).
import { AsyncLocalStorage } from 'node:async_hooks'
import type { EntityManager } from '@mikro-orm/core'
import type { NextFunction, Request, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { acceptedLanguages, isLanguageSetting, type Locale, localeFromLanguages, setScopedLocale } from './locale.ts'
import { requestEm } from './request-em.ts'
import { getSettingSync, languageSettingOf } from './settings.ts'

const requestLocale = new AsyncLocalStorage<Locale>()

setScopedLocale(() => requestLocale.getStore())

/** Runs fn (and what it awaits) in this locale. */
export const withLocale = <T>(locale: Locale, fn: () => T): T => requestLocale.run(locale, fn)

/** The stored language, 'auto' as en-GB: for messages without a request (ntfy). */
export async function storedLocale(em: EntityManager): Promise<Locale> {
  const setting = await languageSettingOf(em)
  return setting === 'auto' ? 'en-GB' : setting
}

// TEMP(orm-port 1e): sync variant for main.ts (the food import runner's locale() is synchronous), remove when it is ported
export function storedLocaleSync(db: DatabaseSync): Locale {
  const setting = getSettingSync<unknown>(db, 'language')
  return isLanguageSetting(setting) && setting !== 'auto' ? setting : 'en-GB'
}

/** The locale of an answer to this request. */
export async function localeOf(em: EntityManager, req: Request): Promise<Locale> {
  const setting = await languageSettingOf(em)
  if (setting !== 'auto') return setting
  return localeFromLanguages(acceptedLanguages(req.get('Accept-Language')))
}

/**
 * Express middleware: the rest of the request runs in its locale (after express.json and ormContext, so next() runs
 * it directly and the request's EntityManager is there).
 */
export const localeMiddleware = () => async (req: Request, _res: Response, next: NextFunction) =>
  withLocale(await localeOf(requestEm(), req), next)
