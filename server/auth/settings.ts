// How people sign in (docs/reference.md, "Accounts and sign-in"), from the environment: AUTH, PASSWORD_LOGIN,
// COOKIE_SECURE, SESSION_DAYS, PUBLIC_URL, ADMIN_USERNAME + ADMIN_PASSWORD. A typo, or a setting that leaves no way to
// sign in, stops the start with what to write (as FOOD_IMPORT and RATE_LIMIT do).
import { passwordProblem, usernameProblem, normalUsername } from './passwords.ts'

/**
 * accounts: people sign in (the default). none: nobody signs in, every request is the first person's (as before
 * there was a login; only on a private network). header (a trusted proxy names the person) is a later version's.
 */
export type AuthMode = 'accounts' | 'none'

/** A way to sign in an instance offers. Later versions add 'passkey' and 'oidc'. (The CLI's link is none: break-glass.) */
export type SignInMethod = 'password'

export type AuthSettings = {
  mode: AuthMode
  /** PASSWORD_LOGIN: whether POST /api/auth/login takes passwords. Default on. */
  passwordLogin: boolean
  /** COOKIE_SECURE: the device cookie's Secure flag: 'auto' when the request came over HTTPS (req.secure), or always/never. */
  cookieSecure: 'auto' | boolean
  /** SESSION_DAYS: a session ends this many days after it was last used (and a year after signing in at the latest). */
  sessionDays: number
  /** PUBLIC_URL: the address the app is opened at (its origin, no path), for the links in the log; none when unset. */
  publicUrl?: string
  /** ADMIN_USERNAME + ADMIN_PASSWORD: the first admin's name and password, set at start while no admin can sign in. */
  admin?: { username: string; password: string }
}

/** The longest SESSION_DAYS: a session never lasts longer than a year after signing in anyway. */
export const maxSessionDays = 365

const on = ['', 'true', 'on', '1', 'yes']
const off = ['false', 'off', '0', 'no']

/** The settings from env; throws with what to write for a value that isn't one, or a set that leaves no way in. */
export function authSettings(env: Record<string, string | undefined> = process.env): AuthSettings {
  const auth = env.AUTH?.trim().toLowerCase() || 'accounts'
  if (auth === 'header')
    throw new Error('AUTH=header (sign-in by a trusted proxy) is not there yet in this version. Use AUTH=accounts or AUTH=none.')
  if (auth !== 'accounts' && auth !== 'none') throw new Error(`Unknown AUTH "${env.AUTH}". Use accounts (the default) or none.`)

  const password = env.PASSWORD_LOGIN?.trim().toLowerCase() ?? ''
  if (!on.includes(password) && !off.includes(password))
    throw new Error(`PASSWORD_LOGIN must be true or false, not "${env.PASSWORD_LOGIN}".`)

  const secure = env.COOKIE_SECURE?.trim().toLowerCase() || 'auto'
  if (!['auto', 'true', 'false'].includes(secure))
    throw new Error(`COOKIE_SECURE must be auto (Secure when the request came over HTTPS), true or false, not "${env.COOKIE_SECURE}".`)

  const days = env.SESSION_DAYS?.trim() || '30'
  if (!/^\d+$/.test(days) || Number(days) < 1 || Number(days) > maxSessionDays)
    throw new Error(`SESSION_DAYS must be a whole number of days from 1 to ${maxSessionDays}, not "${env.SESSION_DAYS}".`)

  const settings: AuthSettings = {
    mode: auth,
    passwordLogin: on.includes(password),
    cookieSecure: secure === 'auto' ? 'auto' : secure === 'true',
    sessionDays: Number(days),
    publicUrl: publicUrlOf(env.PUBLIC_URL),
    admin: adminOf(env.ADMIN_USERNAME, env.ADMIN_PASSWORD),
  }
  // Without a way to sign in nobody could; the CLI's sign-in link is for emergencies, not a way to sign in every day.
  if (settings.mode === 'accounts' && signInMethods(settings).length === 0)
    throw new Error('PASSWORD_LOGIN=false leaves no way to sign in (there is no other one yet): remove it, or set AUTH=none.')
  return settings
}

/** The ways to sign in settings offer (none with AUTH=none). Later versions add passkeys and OIDC here. */
export function signInMethods(settings: AuthSettings): SignInMethod[] {
  if (settings.mode !== 'accounts') return []
  return settings.passwordLogin ? ['password'] : []
}

/** PUBLIC_URL: http(s)://host[:port], a trailing slash allowed, no path; its origin. */
function publicUrlOf(value: string | undefined) {
  const text = value?.trim()
  if (!text) return undefined
  let url: URL | undefined
  try {
    url = new URL(text)
  } catch {
    url = undefined
  }
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash || url.username)
    throw new Error(`PUBLIC_URL must be the address the app is opened at, such as https://pumpernickel.example.com (no path), not "${value}".`)
  return url.origin
}

function adminOf(username: string | undefined, password: string | undefined) {
  if (!username && !password) return undefined
  if (!username || !password) throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD go together: set both, or neither.')
  if (usernameProblem(normalUsername(username)))
    throw new Error(`ADMIN_USERNAME must be 1 to 64 of a-z, 0-9, '.', '_' and '-' (upper case is made lower case), not "${username}".`)
  if (passwordProblem(password)) throw new Error('ADMIN_PASSWORD must be 10 to 256 characters long.')
  return { username: normalUsername(username), password }
}
