import { hashPassword, mostAtOnce, normalUsername, passwordProblem, scryptRuns, usernameProblem, verifyPassword } from './passwords.ts'

// Each password hashed or checked is ~80 ms of scrypt on a laptop, several times that on a Raspberry Pi.
vi.setConfig({ testTimeout: 30_000 })

// Lower than the tests' cost (N=2^10, server/testing/test-setup.ts).
const cheap = { N: 2 ** 8, r: 8, p: 1 }

test('a hash is scrypt$N$r$p$salt$hash at the current cost (in the tests N=2^10), with a new salt each time', async () => {
  const one = await hashPassword('correct horse battery')
  const two = await hashPassword('correct horse battery')
  const parts = one.split('$')
  expect(parts.slice(0, 4)).toEqual(['scrypt', '1024', '8', '1'])
  expect(Buffer.from(parts[4], 'base64')).toHaveLength(16)
  expect(Buffer.from(parts[5], 'base64')).toHaveLength(32)
  expect(two).not.toBe(one)
})

test("outside the tests the cost is N=2^15, r=8, p=1, and a hash below the tests' cost but at it is not hashed again", async () => {
  vi.resetModules() // passwords.ts as the server loads it: nobody set a cost for tests
  const production = await import('./passwords.ts')
  const parts = (await production.hashPassword('correct horse battery')).split('$')
  expect(parts.slice(0, 4)).toEqual(['scrypt', '32768', '8', '1'])
  expect(production.needsRehash({ N: 1024, r: 8, p: 1 })).toBe(true)
  expect(production.needsRehash({ N: 32768, r: 8, p: 1 })).toBe(false)
})

test('verify: the right password, not a wrong one; the same text in another Unicode form is the same password', async () => {
  const stored = await hashPassword('Käsebrot mit Senf')
  expect(await verifyPassword(stored, 'Käsebrot mit Senf')).toEqual({ ok: true, rehash: false })
  expect(await verifyPassword(stored, 'käsebrot mit Senf')).toEqual({ ok: false, rehash: false })
  expect(await verifyPassword(stored, 'Käsebrot mit Senf')).toEqual({ ok: true, rehash: false }) // decomposed ä
})

test('a hash of a lower cost is right, and asks to be hashed again; a wrong password never does', async () => {
  const stored = await hashPassword('an old password', cheap)
  expect(stored.split('$')[1]).toBe('256')
  expect(await verifyPassword(stored, 'an old password')).toEqual({ ok: true, rehash: true })
  expect(await verifyPassword(stored, 'not the password')).toEqual({ ok: false, rehash: false })
})

test('no hash, a broken one or a password longer than can be set: wrong, after the same work (a hash is computed)', async () => {
  await verifyPassword(undefined, 'warm-up') // the dummy hash, made once
  for (const stored of [undefined, null, '', 'scrypt$1$1$1$x$y', 'plain text', `scrypt$${2 ** 30}$8$1$AAAAAAAAAAA=$${'A'.repeat(43)}=`]) {
    const before = scryptRuns()
    expect(await verifyPassword(stored, 'any password at all')).toEqual({ ok: false, rehash: false })
    expect(scryptRuns() - before, String(stored)).toBe(1)
  }
  const stored = await hashPassword('x'.repeat(10))
  const before = scryptRuns()
  expect(await verifyPassword(stored, 'x'.repeat(10_000))).toEqual({ ok: false, rehash: false })
  expect(scryptRuns() - before).toBe(1)
})

test('at most two hashes run at once; the others wait their turn, and all are done', async () => {
  const hashes = await Promise.all(Array.from({ length: 6 }, (_, i) => hashPassword(`password number ${i}`, cheap)))
  expect(mostAtOnce()).toBe(2)
  expect(await Promise.all(hashes.map((stored, i) => verifyPassword(stored, `password number ${i}`)))).toEqual(hashes.map(() => ({ ok: true, rehash: true })))
})

test('password rules: 10 to 256 characters, nothing else', () => {
  expect(passwordProblem('123456789')).toBe('short')
  expect(passwordProblem('1234567890')).toBeUndefined()
  expect(passwordProblem('x'.repeat(256))).toBeUndefined()
  expect(passwordProblem('x'.repeat(257))).toBe('long')
  expect(passwordProblem('😀'.repeat(256))).toBeUndefined() // characters, not UTF-16 units
  expect(passwordProblem('         a')).toBeUndefined() // spaces count
})

test('usernames: trimmed and lower-case, 1 to 64 of a-z 0-9 . _ -', () => {
  expect(normalUsername('  Ann.B ')).toBe('ann.b')
  for (const ok of ['a', 'ann', 'ann.b', 'ann_b-2', 'x'.repeat(64)]) expect(usernameProblem(ok), ok).toBeUndefined()
  expect(usernameProblem('')).toBe('length')
  expect(usernameProblem('x'.repeat(65))).toBe('length')
  for (const bad of ['ann b', 'änn', 'ann@home', 'Ann', 'ann/b']) expect(usernameProblem(bad), bad).toBe('characters')
})
