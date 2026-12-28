// The rate limits of the routes that try a password or sign someone in (docs/reference/rate-limits.md, "Rate limits"):
// failed tries, per address, per username tried and per signed-in person. They run on their routes, after the body is
// read, each group in its order: a limit that refuses ends the chain, so the ones after it don't count that try.
import type { NextFunction, Request, Response } from 'express'
import { rateLimit, type Options } from 'express-rate-limit'
import type { Orm } from '../platform/orm.ts'
import type { SignInOptions } from './answers.ts'
import { knownDevice } from './known-devices.ts'
import { personIdOf } from './request-auth.ts'

/**
 * Marks a route of a signed-in person: only a wrong password counts there (res.locals.wrongPassword, set where one is
 * refused). A 403 reauth, a 403 for want of the password (none given: guards.ts), a 400, a 401 person or a passkey
 * being added that fails is no guess, and must not spend the household's failed sign-ins at the address.
 */
const onlyWrongPassword = (_req: Request, res: Response, next: NextFunction) => {
  res.locals.onlyWrongPassword = true
  next()
}
const countsNothing = (_req: Request, res: Response) => (res.locals.onlyWrongPassword ? res.locals.wrongPassword !== true : res.statusCode < 400)

/** The limits of SignInOptions, from the options of the groups signIn and signInName (platform/rate-limit.ts). */
export function signInLimits(limits: Record<'signIn' | 'signInName', Partial<Options>>, orm: Orm) {
  const address = rateLimit({ ...limits.signIn, requestWasSuccessful: countsNothing })
  // A device the person of the username signed in on before is not counted per username, nor refused by it
  // (known-devices.ts): failed sign-ins for a name don't lock its person out of their own devices.
  const skipped = limits.signInName.skip
  const username = rateLimit({ ...limits.signInName, skip: async (req, res) => (await skipped?.(req, res)) || knownDevice(orm.em.fork(), req) })
  // A signed-in person's password: counted per person, whatever username a body names.
  const person = rateLimit({
    ...limits.signInName,
    identifier: 'signInPerson',
    keyGenerator: (req) => `person:${personIdOf(req) ?? ''}`,
    requestWasSuccessful: countsNothing,
  })
  return {
    passwordLimits: [address, username],
    reauthLimits: [onlyWrongPassword, address, person],
    // Per person only: the household's failed sign-ins at the address don't block the admin's links.
    linkLimits: [onlyWrongPassword, person],
    // A passkey's sign-in has no username: per address only, in the same count as passwords.
    addressLimits: [address],
  } satisfies Partial<SignInOptions>
}
