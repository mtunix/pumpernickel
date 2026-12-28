import { authSettings, headerName, passkeysOffNote } from './settings.ts'
import { signInMethods } from './me.ts'

test('defaults: accounts, password sign-in on, Secure when HTTPS, 30 days, no public address, no admin', () => {
  const settings = authSettings({})
  expect(settings).toEqual({ mode: 'accounts', passwordLogin: true, cookieSecure: 'auto', sessionDays: 30, publicUrl: undefined, admin: undefined })
  expect(signInMethods(settings)).toEqual(['password'])
})

test('AUTH: accounts, header or none; anything else stops the start', () => {
  expect(authSettings({ AUTH: ' None ' }).mode).toBe('none')
  expect(signInMethods(authSettings({ AUTH: 'none' }))).toEqual([])
  expect(authSettings({ AUTH: 'accounts' }).mode).toBe('accounts')
  expect(() => authSettings({ AUTH: 'off' })).toThrow('Unknown AUTH "off". Use accounts (the default), header or none.')
})

const header = { AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1', AUTH_ADMINS: 'ann' }

test('AUTH=header: the header, the proxies (addresses and ranges, v4 and v6) and the admins (as names are kept), all needed', () => {
  const settings = authSettings({
    ...header,
    AUTH_TRUSTED_PROXIES: ' 127.0.0.1, 172.16.0.0/12 ::1  fd00::/8',
    AUTH_ADMINS: ' Ann@Example.com , bea,ann@example.com',
  })
  expect(settings.mode).toBe('header')
  expect(signInMethods(settings)).toEqual([]) // (no sign-in page)
  expect(settings.header).toMatchObject({
    header: 'Remote-User',
    trustedProxies: ['127.0.0.1', '172.16.0.0/12', '::1', 'fd00::/8'],
    admins: ['ann@example.com', 'bea'],
  })
  const trusted = settings.header!.trusted
  expect([
    trusted.check('127.0.0.1'),
    trusted.check('172.20.1.2'),
    trusted.check('172.32.0.1'),
    trusted.check('::1', 'ipv6'),
    trusted.check('fd12::1', 'ipv6'),
    trusted.check('10.0.0.1'),
  ]).toEqual([true, true, false, true, true, false])
  expect(() => authSettings({ ...header, AUTH_HEADER: '' })).toThrow('AUTH=header needs AUTH_HEADER')
  for (const bad of ['Remote User', 'Cookie', 'x-forwarded-for', 'X-Pumpernickel-Person', 'Host'])
    expect(() => authSettings({ ...header, AUTH_HEADER: bad }), bad).toThrow(`not "${bad}"`)
  expect(() => authSettings({ ...header, AUTH_TRUSTED_PROXIES: '' })).toThrow('AUTH=header needs AUTH_TRUSTED_PROXIES')
  for (const bad of ['localhost', '10.0.0.0/33', '::1/129', '10.0.0.1/8/1', '10.0.0/8', '1.2.3.4/x'])
    expect(() => authSettings({ ...header, AUTH_TRUSTED_PROXIES: bad }), bad).toThrow(`AUTH_TRUSTED_PROXIES: "${bad}" is no IP address or range`)
  expect(() => authSettings({ ...header, AUTH_ADMINS: ' , ' })).toThrow('AUTH=header needs AUTH_ADMINS')
  expect(() => authSettings({ ...header, AUTH_ADMINS: 'ann, two words' })).toThrow(`"two words" can't be one.`)
  expect(() => authSettings({ ...header, ADMIN_USERNAME: 'ann', ADMIN_PASSWORD: 'long enough secret' })).toThrow('are not used with AUTH=header')
})

test('the AUTH=header settings with another AUTH: a typo, refused', () => {
  expect(() => authSettings({ AUTH_HEADER: 'Remote-User' })).toThrow('AUTH_HEADER is only for AUTH=header')
  expect(() => authSettings({ AUTH: 'none', AUTH_TRUSTED_PROXIES: '127.0.0.1', AUTH_ADMINS: 'ann' })).toThrow(
    'AUTH_TRUSTED_PROXIES, AUTH_ADMINS are only for AUTH=header',
  )
})

test('a name from the header: trimmed, lower-case, printable ASCII, no comma (a header sent twice), at most 254', () => {
  expect(headerName('  Ann@Example.COM ')).toBe('ann@example.com')
  expect(headerName('a'.repeat(254))).toBe('a'.repeat(254))
  for (const bad of [undefined, '', '   ', 'a'.repeat(255), 'ann, bea', 'two words', 'tab\there', 'ünï', 'x\u0000'])
    expect(headerName(bad), String(bad)).toBeUndefined()
})

const oidc = {
  OIDC_ISSUER: 'https://id.example.com/realms/home',
  OIDC_CLIENT_ID: 'pumpernickel',
  OIDC_CLIENT_SECRET: ' secret ',
  PUBLIC_URL: 'https://pn.example.com',
}

test('OIDC: issuer, client id and secret together, PUBLIC_URL, https (http only on this machine); the button’s name', () => {
  const settings = authSettings(oidc)
  expect(settings.oidc).toEqual({ issuer: 'https://id.example.com/realms/home', clientId: 'pumpernickel', clientSecret: 'secret', name: 'id.example.com' })
  expect(signInMethods(settings)).toEqual(['password', 'oidc', 'passkey']) // (PUBLIC_URL is https: passkeys too)
  expect(signInMethods(authSettings({ ...oidc, PASSKEYS: 'false' }))).toEqual(['password', 'oidc'])
  expect(authSettings({ ...oidc, OIDC_NAME: ' Home ID ' }).oidc?.name).toBe('Home ID')
  expect(() => authSettings({ ...oidc, OIDC_NAME: 'x'.repeat(61) })).toThrow('OIDC_NAME is the name on the sign-in button')
  expect(() => authSettings({ ...oidc, OIDC_CLIENT_SECRET: '' })).toThrow(
    'OIDC needs OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET together; OIDC_CLIENT_SECRET is missing.',
  )
  expect(() => authSettings({ OIDC_NAME: 'Home ID' })).toThrow('OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET are missing')
  expect(() => authSettings({ ...oidc, PUBLIC_URL: '' })).toThrow('OIDC needs PUBLIC_URL')
  for (const bad of ['id.example.com', 'http://id.example.com', 'https://id.example.com/?x=1', 'https://user:pw@id.example.com', 'ftp://id.example.com'])
    expect(() => authSettings({ ...oidc, OIDC_ISSUER: bad }), bad).toThrow('OIDC_ISSUER must be the provider')
  for (const good of ['http://localhost:9000', 'http://127.0.0.1:9000/', 'http://[::1]:9000'])
    expect(authSettings({ ...oidc, OIDC_ISSUER: good }).oidc?.issuer, good).toBe(good)
  expect(() => authSettings({ ...oidc, AUTH: 'none' })).toThrow('OIDC is for AUTH=accounts')
  expect(() => authSettings({ ...oidc, AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1', AUTH_ADMINS: 'ann' })).toThrow(
    'OIDC is for AUTH=accounts',
  )
})

test('PASSWORD_LOGIN=false: with OIDC only the provider; without, no way in is left: the start stops (with AUTH=none it is fine)', () => {
  expect(signInMethods(authSettings({ ...oidc, PASSWORD_LOGIN: 'false', PASSKEYS: 'false' }))).toEqual(['oidc'])
  expect(() => authSettings({ ...oidc, PASSWORD_LOGIN: 'false', ADMIN_USERNAME: 'ann', ADMIN_PASSWORD: 'long enough secret' })).toThrow(
    'ADMIN_PASSWORD needs password sign-in',
  )
  expect(() => authSettings({ PASSWORD_LOGIN: 'false' })).toThrow('PASSWORD_LOGIN=false leaves no way to sign in: set up OIDC')
  expect(authSettings({ PASSWORD_LOGIN: 'false', AUTH: 'none' }).passwordLogin).toBe(false)
  expect(authSettings({ PASSWORD_LOGIN: 'TRUE' }).passwordLogin).toBe(true)
  expect(() => authSettings({ PASSWORD_LOGIN: 'maybe' })).toThrow('PASSWORD_LOGIN must be true or false, not "maybe".')
})

test('COOKIE_SECURE, SESSION_DAYS', () => {
  expect(authSettings({ COOKIE_SECURE: 'true' }).cookieSecure).toBe(true)
  expect(authSettings({ COOKIE_SECURE: 'false' }).cookieSecure).toBe(false)
  expect(() => authSettings({ COOKIE_SECURE: 'yes' })).toThrow('COOKIE_SECURE must be auto')
  expect(authSettings({ SESSION_DAYS: '7' }).sessionDays).toBe(7)
  expect(authSettings({ SESSION_DAYS: '365' }).sessionDays).toBe(365)
  for (const bad of ['0', '366', '1.5', '-3', 'week']) expect(() => authSettings({ SESSION_DAYS: bad }), bad).toThrow('SESSION_DAYS must be a whole number')
})

test('PUBLIC_URL: an http(s) origin without a path', () => {
  expect(authSettings({ PUBLIC_URL: 'https://Pumpernickel.example.com/' }).publicUrl).toBe('https://pumpernickel.example.com')
  expect(authSettings({ PUBLIC_URL: 'http://192.168.1.5:3000' }).publicUrl).toBe('http://192.168.1.5:3000')
  for (const bad of ['pumpernickel.example.com', 'ftp://x.example', 'https://x.example/app', 'https://x.example/?a=1', 'https://user@x.example'])
    expect(() => authSettings({ PUBLIC_URL: bad }), bad).toThrow('PUBLIC_URL must be the address the app is opened at')
})

test('ADMIN_USERNAME and ADMIN_PASSWORD: both or neither, a valid name (made lower-case) and a long enough password', () => {
  expect(authSettings({ ADMIN_USERNAME: ' Ann ', ADMIN_PASSWORD: 'long enough secret' }).admin).toEqual({ username: 'ann', password: 'long enough secret' })
  expect(() => authSettings({ ADMIN_USERNAME: 'ann' })).toThrow('ADMIN_USERNAME and ADMIN_PASSWORD go together')
  expect(() => authSettings({ ADMIN_PASSWORD: 'long enough secret' })).toThrow('ADMIN_USERNAME and ADMIN_PASSWORD go together')
  expect(() => authSettings({ ADMIN_USERNAME: 'ann b', ADMIN_PASSWORD: 'long enough secret' })).toThrow('ADMIN_USERNAME must be 1 to 64')
  expect(() => authSettings({ ADMIN_USERNAME: 'ann', ADMIN_PASSWORD: 'short' })).toThrow('ADMIN_PASSWORD must be 10 to 256 characters long.')
})

test("PASSKEYS: on with AUTH=accounts where PUBLIC_URL can be a passkey's address (https://<domain>, http://localhost); never an IP", () => {
  const on = authSettings({ PUBLIC_URL: 'https://Pn.Example.com:8443/' })
  expect(on.passkeys).toEqual({ rpId: 'pn.example.com', origin: 'https://pn.example.com:8443' })
  expect(signInMethods(on)).toEqual(['password', 'passkey'])
  expect(passkeysOffNote(on, {})).toBeUndefined()
  expect(authSettings({ PUBLIC_URL: 'http://localhost:3000' }).passkeys).toEqual({ rpId: 'localhost', origin: 'http://localhost:3000' })
  expect(authSettings({ PUBLIC_URL: 'http://pn.localhost' }).passkeys).toEqual({ rpId: 'pn.localhost', origin: 'http://pn.localhost' })
  expect(authSettings({ PUBLIC_URL: 'https://pn.example.com', PASSKEYS: 'TRUE' }).passkeys?.rpId).toBe('pn.example.com')
  // Off, said at the start, where PUBLIC_URL can't be: http on another host, an IP address (http or https), none.
  for (const url of ['http://192.168.1.2:3000', 'http://pn.example.com', 'https://192.168.1.2', 'https://[fd00::1]', 'http://127.0.0.1:3000', undefined]) {
    const settings = authSettings({ PUBLIC_URL: url })
    expect(settings.passkeys, url).toBeUndefined()
    expect(signInMethods(settings), url).toEqual(['password'])
    expect(passkeysOffNote(settings, {}), url).toMatch(/^Passkeys are off: PUBLIC_URL must be https:\/\/… \(or http:\/\/localhost\) \(/)
    // With PASSKEYS=true that stops the start, saying why.
    expect(() => authSettings({ PUBLIC_URL: url, PASSKEYS: 'true' }), url).toThrow('PASSKEYS=true needs PUBLIC_URL to be the https:// address')
  }
  expect(passkeysOffNote(authSettings({ PUBLIC_URL: 'http://192.168.1.2' }), {})).toContain('is not https')
  expect(passkeysOffNote(authSettings({ PUBLIC_URL: 'https://192.168.1.2' }), {})).toContain("is an IP address, which can't be a passkey's domain")
  expect(passkeysOffNote(authSettings({}), {})).toContain('PUBLIC_URL is not set')
  // PASSKEYS=false: off, and nothing said.
  const offSettings = authSettings({ PUBLIC_URL: 'https://pn.example.com', PASSKEYS: 'false' })
  expect(offSettings.passkeys).toBeUndefined()
  expect(passkeysOffNote(offSettings, { PASSKEYS: 'false' })).toBeUndefined()
  expect(() => authSettings({ PASSKEYS: 'maybe' })).toThrow('PASSKEYS must be true or false, not "maybe".')
  // Not with AUTH=header or none.
  expect(() => authSettings({ ...header, PUBLIC_URL: 'https://pn.example.com', PASSKEYS: 'true' })).toThrow('PASSKEYS=true is for AUTH=accounts')
  expect(() => authSettings({ AUTH: 'none', PUBLIC_URL: 'https://pn.example.com', PASSKEYS: 'true' })).toThrow('PASSKEYS=true is for AUTH=accounts')
  expect(authSettings({ ...header, PUBLIC_URL: 'https://pn.example.com' }).passkeys).toBeUndefined()
  expect(passkeysOffNote(authSettings({ AUTH: 'none' }), {})).toBeUndefined()
  // A passkey-only instance: PASSWORD_LOGIN=false with passkeys is a way in; ADMIN_PASSWORD still needs passwords.
  const only = authSettings({ PUBLIC_URL: 'https://pn.example.com', PASSWORD_LOGIN: 'false' })
  expect(signInMethods(only)).toEqual(['passkey'])
  expect(() =>
    authSettings({ PUBLIC_URL: 'https://pn.example.com', PASSWORD_LOGIN: 'false', ADMIN_USERNAME: 'ann', ADMIN_PASSWORD: 'long enough secret' }),
  ).toThrow('(the setup link can be completed with OIDC or a passkey)')
  expect(() => authSettings({ PUBLIC_URL: 'https://pn.example.com', PASSWORD_LOGIN: 'false', PASSKEYS: 'false' })).toThrow(
    'PASSWORD_LOGIN=false leaves no way to sign in',
  )
})
