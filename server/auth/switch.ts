// The account switcher (docs/reference/accounts.md, "Accounts and sign-in"): several people signed in on one device (a
// browser: sessions.ts), one of them active. The server keeps who is active (devices.active_user_id) and answers every
// request for that person only (a request naming someone else in X-Pumpernickel-Person gets 401: guards.ts); switching
// is a request here, so a PIN is checked here, never by the page.
// - GET /api/auth/device: who is signed in on this device (names only, nothing of anyone's data), for the switcher and
//   the chooser that shows when nobody is active.
// - POST /api/auth/switch { userId, pin? }: makes another person signed in on the device the active one (their PIN
//   first, if they set one), or with userId null nobody (lock). No new device token: the token is the device's.
// - PUT + DELETE /api/me/pin: the active person's PIN, 4 to 6 digits, stored as a password is (scrypt).
// A PIN keeps others at this browser from switching to someone; it is no way in (ways-in.ts), never accepted where a
// password is, and never logged. Tries are counted per session (sessions.pin_failures) before the PIN is checked, so
// tries sent at once can't have more than five checked (a sixth is answered "wait" unchecked); the fifth wrong one ends
// the session (sign in again). A right one sets the count back to 0, as a new sign-in does.
// These routes need AUTH=accounts; with AUTH=header or none they answer as the other routes of signing in (offIn).
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { userOf } from '../platform/owner.ts'
import { requestEm } from '../platform/request-em.ts'
import { User } from '../platform/users.ts'
import { hashPassword, verifyPassword } from './passwords.ts'
import { me, offIn, type SignInOptions } from './auth.routes.ts'
import { authOf, deviceCookieHeader, endSession, sessionEnded } from './sessions.ts'
import { Device, Session } from './entities.ts'

/** A test's way in between countTry's read and its write (switch.test.ts holds tries there, so they read at once). */
export const countSeam = { read: async () => {} }

/** Wrong PINs in a row that end the session. */
export const pinTries = 5

/** Whether text is a PIN that can be set: 4 to 6 ASCII digits. */
export const isPin = (text: unknown): text is string => typeof text === 'string' && /^[0-9]{4,6}$/.test(text)

const isUuid = (text: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(text)

/**
 * Counts a PIN try of the session sessionId before it is checked: compare-and-set on pin_failures, again until it
 * holds, so two tries at once never get the same count. Returns the count with this try (1 to pinTries), or false when
 * pinTries are counted already (tries sent at once, still being checked: this one isn't), or undefined when the
 * session is gone (the fifth wrong one ended it).
 */
async function countTry(em: EntityManager, sessionId: string): Promise<number | false | undefined> {
  for (;;) {
    const row = await em.fork().findOne(Session, { id: sessionId }, { fields: ['pinFailures'] })
    await countSeam.read()
    if (!row) return undefined
    if (row.pinFailures >= pinTries) return false
    if ((await em.nativeUpdate(Session, { id: sessionId, pinFailures: row.pinFailures }, { pinFailures: row.pinFailures + 1 })) === 1)
      return row.pinFailures + 1
  }
}

/** The routes anyone at a device may ask (before requirePerson: they work while nobody is active). */
export function registerSwitchRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options
  const accounts = settings.mode === 'accounts'
  const off = offIn(settings)

  /** The people signed in on deviceId whose session hasn't ended and who aren't disabled, oldest sign-in first. */
  async function devicePeople(em: EntityManager, deviceId: string, now = new Date()) {
    const sessions = (await em.find(Session, { deviceId }, { orderBy: { createdAt: 'asc', id: 'asc' } })).filter((row) => !sessionEnded(row, settings, now))
    const users = new Map(
      (
        await em.find(
          User,
          { id: { $in: sessions.map((row) => row.personId) }, disabledAt: null },
          { fields: ['id', 'username', 'displayName', 'switchPinHash'] },
        )
      ).map((user) => [user.id, user]),
    )
    return sessions.flatMap((row) => {
      const user = users.get(row.personId)
      return user ? [{ session: row, user }] : []
    })
  }

  // { people: [{ id, username, displayName, hasPin, active }] }: who is signed in on this device (none without its
  // cookie). Names only: the switcher's list.
  app.get('/api/auth/device', async (req, res) => {
    if (!accounts) return off(res)
    const deviceId = authOf(req).deviceId
    if (!deviceId) return res.json({ people: [] })
    const em = requestEm()
    const device = await em.findOne(Device, { id: deviceId }, { fields: ['activePersonId'] })
    const people = await devicePeople(em, deviceId)
    res.json({
      people: people.map(({ user }) => ({
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        hasPin: !!user.switchPinHash,
        active: user.id === device?.activePersonId,
      })),
    })
  })

  // { userId, pin? }: userId (signed in on this device) becomes the device's active person; their PIN first, if they
  // have one. { userId: null }: nobody is active (lock): the chooser shows, and each person's PIN is asked again.
  app.post('/api/auth/switch', async (req, res) => {
    if (!accounts) return off(res)
    const deviceId = authOf(req).deviceId
    if (!deviceId) return res.status(401).json({ error: t().auth.signIn })
    const em = requestEm()
    const { userId, pin } = (req.body ?? {}) as { userId?: unknown; pin?: unknown }
    if (userId === null) {
      await em.nativeUpdate(Device, { id: deviceId }, { activePersonId: null })
      return res.status(204).end()
    }
    if (typeof userId !== 'string') return res.status(400).json({ error: 'Send userId: a person signed in on this device, or null.' })
    const signedOut = () => res.status(404).json({ error: t().auth.switchSignedOut, reason: 'signed-out' })
    const id = userId.toLowerCase()
    if (!isUuid(id)) return signedOut()
    const found = (await devicePeople(em, deviceId)).find(({ user }) => user.id === id)
    if (!found) {
      // Ended, disabled, or never here: whatever there is of it on this device goes.
      await em.nativeDelete(Session, { deviceId, personId: id })
      return signedOut()
    }
    const { session, user } = found
    const device = await em.findOne(Device, { id: deviceId }, { fields: ['activePersonId'] })
    if (device?.activePersonId === id) return res.json(await me(em, id, settings))
    if (user.switchPinHash) {
      // No PIN sent: asked for, not counted (a try is a PIN).
      if (pin === undefined || pin === null || pin === '')
        return res.status(403).json({ error: t().auth.pinNeeded, reason: 'pin', triesLeft: pinTries - session.pinFailures })
      const count = await countTry(em, session.id)
      if (count === undefined) return signedOut()
      // pinTries counted, not all checked yet (sent at once): this one isn't checked; the last of those decides.
      if (count === false) return res.status(403).json({ error: t().auth.pinWait, reason: 'pin', triesLeft: 0 })
      if (!(await verifyPassword(user.switchPinHash, typeof pin === 'string' ? pin : '')).ok) {
        if (count >= pinTries) {
          const left = await endSession(em, deviceId, session.id)
          if (!left) res.append('Set-Cookie', deviceCookieHeader(req, settings))
          log(`Switch: "${user.username}" was signed out on a device after ${pinTries} wrong PINs.`)
          return res.status(403).json({ error: t().auth.pinLocked(pinTries), reason: 'pin-locked' })
        }
        return res.status(403).json({ error: t().auth.wrongPin(pinTries - count), reason: 'pin', triesLeft: pinTries - count })
      }
    }
    const at = new Date().toISOString()
    // (The session could have ended meanwhile: a fifth wrong PIN at the same time, signed out in another tab.) Switched
    // into, it is no proof any more that the person is here (ways-in.ts).
    if ((await em.nativeUpdate(Session, { id: session.id }, { pinFailures: 0, lastUsedAt: at, switchedInAt: at })) === 0) return signedOut()
    await em.nativeUpdate(Device, { id: deviceId }, { activePersonId: id, lastUsedAt: at })
    res.json(await me(em, id, settings))
  })
}

/** The active person's PIN (after requirePerson). */
export function registerPinRoutes(app: Express, options: SignInOptions) {
  const { settings } = options
  const off = offIn(settings)

  // { pin }: 4 to 6 digits; asked when someone switches to this person on a device. No password asked: only the
  // active person can, and the worst someone using their session can do is keep them from switching (a sign-in
  // cures it).
  app.put('/api/me/pin', async (req, res) => {
    if (settings.mode !== 'accounts') return off(res)
    const pin = (req.body as { pin?: unknown } | undefined)?.pin
    if (!isPin(pin)) return res.status(400).json({ error: t().auth.pinFormat })
    const em = requestEm()
    await em.nativeUpdate(User, { id: userOf(em) }, { switchPinHash: await hashPassword(pin) })
    res.status(204).end()
  })

  app.delete('/api/me/pin', async (_req, res) => {
    if (settings.mode !== 'accounts') return off(res)
    const em = requestEm()
    await em.nativeUpdate(User, { id: userOf(em) }, { switchPinHash: null })
    res.status(204).end()
  })
}
