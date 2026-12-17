// How people sign in (docs/reference.md, "Accounts and sign-in"), from the environment: AUTH, PASSWORD_LOGIN,
// COOKIE_SECURE, SESSION_DAYS, PUBLIC_URL, ADMIN_USERNAME + ADMIN_PASSWORD; with AUTH=header AUTH_HEADER,
// AUTH_TRUSTED_PROXIES, AUTH_ADMINS. A typo, or a setting that leaves no way to sign in, stops the start with what to
// write (as FOOD_IMPORT and RATE_LIMIT do).
import { BlockList, isIP } from 'node:net'
import { passwordProblem, usernameProblem, normalUsername } from './passwords.ts'

/**
 * accounts: people sign in (the default). none: nobody signs in, every request is the first person's (as before
 * there was a login; only on a private network). header: a proxy in front signs people in and names them in a header
 * (auth/header.ts), believed only from the proxy's own addresses.
 */
export type AuthMode = 'accounts' | 'none' | 'header'

/** AUTH=header's settings. */
export type HeaderSettings = {
  /** AUTH_HEADER: the request header with the person's name (Remote-User, Tailscale-User-Login, …). */
  header: string
  /** AUTH_TRUSTED_PROXIES: the addresses (and ranges) of the proxies, as written; the header is believed from these only. */
  trustedProxies: string[]
  /** The same, to check a peer's address against. */
  trusted: BlockList
  /** AUTH_ADMINS: the names (as headerName makes them) that are admins; the others are members. */
  admins: string[]
}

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
  /** AUTH=header: the header, the proxies and the admins. */
  header?: HeaderSettings
}

/** The longest SESSION_DAYS: a session never lasts longer than a year after signing in anyway. */
export const maxSessionDays = 365

const on = ['', 'true', 'on', '1', 'yes']
const off = ['false', 'off', '0', 'no']

/** The settings from env; throws with what to write for a value that isn't one, or a set that leaves no way in. */
export function authSettings(env: Record<string, string | undefined> = process.env): AuthSettings {
  const auth = env.AUTH?.trim().toLowerCase() || 'accounts'
  if (auth !== 'accounts' && auth !== 'none' && auth !== 'header')
    throw new Error(`Unknown AUTH "${env.AUTH}". Use accounts (the default), header or none.`)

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
    header: headerOf(auth, env),
  }
  if (auth === 'header' && settings.admin)
    throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD are not used with AUTH=header: AUTH_ADMINS names the admins. Remove them.')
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

/**
 * A name a proxy's header gives, as it is kept and compared (identities, AUTH_ADMINS): trimmed and lower-case; or
 * undefined when it is no name: empty, longer than 254 characters, anything but printable ASCII without spaces, or with
 * a comma (Node joins a header sent twice with ", ": a proxy that adds its header to the client's instead of replacing
 * it must not let the client's one count).
 */
export function headerName(value: string | undefined) {
  const name = value?.trim().toLowerCase()
  return name && /^[\x21-\x7e]{1,254}$/.test(name) && !name.includes(',') ? name : undefined
}

/** Headers that can't be AUTH_HEADER: the browser's, or this app's own, which a client sets as it likes. */
const notAuthHeaders = ['host', 'cookie', 'origin', 'referer', 'user-agent', 'content-type', 'content-length', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-pumpernickel', 'x-pumpernickel-person', 'idempotency-key']

/** AUTH_HEADER, AUTH_TRUSTED_PROXIES, AUTH_ADMINS: required with AUTH=header, refused with another mode (a typo). */
function headerOf(auth: AuthMode, env: Record<string, string | undefined>): HeaderSettings | undefined {
  const given = (['AUTH_HEADER', 'AUTH_TRUSTED_PROXIES', 'AUTH_ADMINS'] as const).filter((name) => env[name]?.trim())
  if (auth !== 'header') {
    if (given.length) throw new Error(`${given.join(', ')} ${given.length === 1 ? 'is' : 'are'} only for AUTH=header (sign-in by a trusted proxy). Remove ${given.length === 1 ? 'it' : 'them'}, or set AUTH=header.`)
    return undefined
  }
  const header = env.AUTH_HEADER?.trim() ?? ''
  if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(header) || notAuthHeaders.includes(header.toLowerCase()))
    throw new Error(`AUTH=header needs AUTH_HEADER: the header in which the proxy names the person, such as Remote-User or Tailscale-User-Login${header ? `, not "${env.AUTH_HEADER}"` : ''}.`)
  const proxies = (env.AUTH_TRUSTED_PROXIES ?? '').split(/[\s,]+/).filter(Boolean)
  if (!proxies.length)
    throw new Error('AUTH=header needs AUTH_TRUSTED_PROXIES: the addresses of the proxy in front (such as 127.0.0.1 or 172.16.0.0/12), the only ones whose header is believed.')
  const trusted = new BlockList()
  for (const proxy of proxies) {
    const [address, bits, ...rest] = proxy.split('/')
    const family = isIP(address)
    const prefix = bits === undefined ? undefined : /^\d{1,3}$/.test(bits) ? Number(bits) : NaN
    if (!family || rest.length || (prefix !== undefined && !(prefix >= 0 && prefix <= (family === 4 ? 32 : 128))))
      throw new Error(`AUTH_TRUSTED_PROXIES: "${proxy}" is no IP address or range (such as 127.0.0.1, ::1 or 10.0.0.0/8).`)
    if (prefix === undefined) trusted.addAddress(address, family === 4 ? 'ipv4' : 'ipv6')
    else trusted.addSubnet(address, prefix, family === 4 ? 'ipv4' : 'ipv6')
  }
  const names = (env.AUTH_ADMINS ?? '').split(',').map((name) => name.trim()).filter(Boolean)
  const admins = names.map(headerName)
  if (!admins.length || admins.some((name) => !name))
    throw new Error(
      'AUTH=header needs AUTH_ADMINS: the names (as the proxy sends them, separated by commas) of the people who are admins' +
        (admins.length ? `; "${names[admins.findIndex((name) => !name)]}" can't be one.` : '.'),
    )
  return { header, trustedProxies: proxies, trusted, admins: [...new Set(admins as string[])] }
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
