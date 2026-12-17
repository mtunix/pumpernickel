import { authSettings, signInMethods } from './settings.ts'

test('defaults: accounts, password sign-in on, Secure when HTTPS, 30 days, no public address, no admin', () => {
  const settings = authSettings({})
  expect(settings).toEqual({ mode: 'accounts', passwordLogin: true, cookieSecure: 'auto', sessionDays: 30, publicUrl: undefined, admin: undefined })
  expect(signInMethods(settings)).toEqual(['password'])
})

test('AUTH: accounts or none; header is a later version; anything else stops the start', () => {
  expect(authSettings({ AUTH: ' None ' }).mode).toBe('none')
  expect(signInMethods(authSettings({ AUTH: 'none' }))).toEqual([])
  expect(authSettings({ AUTH: 'accounts' }).mode).toBe('accounts')
  expect(() => authSettings({ AUTH: 'header' })).toThrow('AUTH=header (sign-in by a trusted proxy) is not there yet')
  expect(() => authSettings({ AUTH: 'off' })).toThrow('Unknown AUTH "off". Use accounts (the default) or none.')
})

test('PASSWORD_LOGIN=false leaves no way to sign in yet: the start stops (with AUTH=none it is fine)', () => {
  expect(() => authSettings({ PASSWORD_LOGIN: 'false' })).toThrow('PASSWORD_LOGIN=false leaves no way to sign in')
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
