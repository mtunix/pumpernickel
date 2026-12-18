// The locale of the server's answers (shared/locale.ts): the stored `language` setting, or with 'auto' the request's
// Accept-Language (the client sends the locale it shows), else en-GB. Kept per request in an AsyncLocalStorage, so
// any message made while answering (deep in a module, t() of shared/i18n/) is in that language without passing it
// around. Work without a request (the reminders' ntfy messages) runs withLocale(await storedLocale(em)).
import { AsyncLocalStorage } from 'node:async_hooks'
import type { EntityManager } from '@mikro-orm/core'
import type { NextFunction, Request, Response } from 'express'
import { acceptedLanguages, type LanguageSetting, type Locale, localeFromLanguages, setScopedLocale } from '../../shared/locale.ts'
import { personOf } from '../platform/owner.ts'
import { requestEm } from '../platform/request-em.ts'
import { languageSettingOf } from './settings.ts'

const requestLocale = new AsyncLocalStorage<Locale>()

setScopedLocale(() => requestLocale.getStore())

/** Runs fn (and what it awaits) in this locale. */
export const withLocale = <T>(locale: Locale, fn: () => T): T => requestLocale.run(locale, fn)

/** The locale of messages without a request (ntfy, the food import) for the language setting: 'auto' is en-GB. */
export const localeWithoutRequest = (setting: LanguageSetting): Locale => (setting === 'auto' ? 'en-GB' : setting)

/** The stored language, 'auto' as en-GB: for messages without a request (ntfy). */
export async function storedLocale(em: EntityManager): Promise<Locale> {
  return localeWithoutRequest(await languageSettingOf(em))
}

/** The locale of an answer to this request: em's person's setting; without a person (not signed in) as 'auto'. */
export async function localeOf(em: EntityManager, req: Request): Promise<Locale> {
  const setting = personOf(em) ? await languageSettingOf(em) : 'auto'
  if (setting !== 'auto') return setting
  return localeFromLanguages(acceptedLanguages(req.get('Accept-Language')))
}

/**
 * Express middleware: the rest of the request runs in its locale (after express.json and ormContext, so next() runs
 * it directly and the request's EntityManager is there).
 */
export const localeMiddleware = () => async (req: Request, _res: Response, next: NextFunction) => withLocale(await localeOf(requestEm(), req), next)
