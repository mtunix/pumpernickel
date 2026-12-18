// Passwords and usernames (docs/reference.md, "Accounts and sign-in").
// A password is stored as scrypt$N$r$p$salt$hash (salt and hash base64): node:crypto's scrypt with N=2^15, r=8, p=1,
// which takes 32 MB and ~80 ms on a laptop per hash (more on a Raspberry Pi). Checking one does the same work whether
// the person exists or not (a dummy hash), so the time of an answer doesn't tell. A stored hash of a lower cost is
// replaced at the next sign-in (needsRehash). At most two hashes run at once (the rest wait their turn): scrypt's
// memory is outside the JavaScript heap, but a burst of sign-ins must not take hundreds of MB. The tests hash at a cheaper
// cost (setCostForTests, server/testing/test-setup.ts).
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

export type ScryptCost = { N: number; r: number; p: number }

/** The cost of new hashes. Raising it rehashes every password at its next sign-in. */
const productionCost: ScryptCost = { N: 2 ** 15, r: 8, p: 1 }
let currentCost = productionCost

/**
 * For the tests only (server/testing/test-setup.ts): new hashes and the dummy at a cheaper cost, and only hashes below it
 * asked to be hashed again. Nothing in the server calls it.
 */
export function setCostForTests(cost: ScryptCost) {
  currentCost = cost
}

const saltBytes = 16
const hashBytes = 32
/** At most this many hashes at once. */
const parallel = 2

/** Passwords: 10 to 256 characters (Unicode code points, after NFC), nothing else asked. */
export const passwordLength = { min: 10, max: 256 } as const
/** Usernames: 1 to 64 of a–z, 0–9, '.', '_', '-', after trimming and lower-casing. */
export const usernameLength = { min: 1, max: 64 } as const

/** A username as it is stored and looked up: trimmed and lower-case ("  Ann.B " → "ann.b"). */
export const normalUsername = (name: string) => name.trim().toLowerCase()

/** What is wrong with a (normalUsername) username, or undefined. */
export function usernameProblem(name: string): 'length' | 'characters' | undefined {
  if (name.length < usernameLength.min || name.length > usernameLength.max) return 'length'
  if (!/^[a-z0-9._-]+$/.test(name)) return 'characters'
  return undefined
}

/** What is wrong with a new password, or undefined. */
export function passwordProblem(password: string): 'short' | 'long' | undefined {
  const length = [...password.normalize('NFC')].length
  if (length < passwordLength.min) return 'short'
  if (length > passwordLength.max) return 'long'
  return undefined
}

// ---- the queue: at most `parallel` hashes at once --------------------------------------------------------------

let running = 0
const waiting: (() => void)[] = []
let runs = 0
let most = 0

/** How many scrypt hashes have been computed in this process (tests: that a check did the work). */
export const scryptRuns = () => runs
/** The most that ran at once in this process (tests: the queue). */
export const mostAtOnce = () => most

async function hash(password: string, salt: Buffer, cost: ScryptCost) {
  if (running >= parallel) await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  most = Math.max(most, running)
  try {
    runs++
    // maxmem: scrypt takes 128·N·r bytes (32 MiB now), and Node's limit must be above that, not equal.
    const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r }
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(password.normalize('NFC'), salt, hashBytes, options, (error, key) => (error ? reject(error) : resolve(key))),
    )
  } finally {
    running--
    waiting.shift()?.()
  }
}

/** A new hash of password at cost (default currentCost; tests store cheaper ones to see them rehashed). */
export async function hashPassword(password: string, cost: ScryptCost = currentCost) {
  const salt = randomBytes(saltBytes)
  const key = await hash(password, salt, cost)
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$')
}

type Stored = { cost: ScryptCost; salt: Buffer; key: Buffer }

/** A stored hash's parts, or undefined for one that isn't scrypt$N$r$p$salt$hash within sane limits. */
function parse(stored: string): Stored | undefined {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt' || !parts.slice(1, 4).every((part) => /^\d{1,8}$/.test(part))) return undefined
  const [N, r, p] = parts.slice(1, 4).map(Number)
  // (N a power of two, as scrypt wants; the limits keep a broken row from asking for gigabytes.)
  if (N < 2 || N > 2 ** 20 || (N & (N - 1)) !== 0 || r < 1 || r > 32 || p < 1 || p > 16) return undefined
  const salt = Buffer.from(parts[4], 'base64')
  const key = Buffer.from(parts[5], 'base64')
  if (salt.length < 8 || key.length !== hashBytes) return undefined
  return { cost: { N, r, p }, salt, key }
}

let dummy: Promise<Stored> | undefined

/** A hash of a random password at the current cost, made once: what an unknown username is checked against. */
const dummyHash = () => (dummy ??= hashPassword(randomBytes(16).toString('base64')).then((text) => parse(text)!))

/**
 * Whether password is the one stored (a hash of hashPassword's), in the same time whether there is one or not: with
 * no hash (an unknown username, a person without a password, a broken row) it is checked against a dummy hash and is
 * wrong. A password longer than any that can be set is wrong too, after the same work. rehash: right, but stored at a
 * lower cost than currentCost.
 */
export async function verifyPassword(stored: string | null | undefined, password: string): Promise<{ ok: boolean; rehash: boolean }> {
  const parsed = stored ? parse(stored) : undefined
  const target = parsed ?? (await dummyHash())
  const tooLong = typeof password !== 'string' || password.length > passwordLength.max * 2 // (UTF-16 units: ≥ 256 code points)
  const key = await hash(tooLong ? '' : password, target.salt, target.cost)
  const same = timingSafeEqual(key, target.key)
  const ok = parsed !== undefined && same && !tooLong
  return { ok, rehash: ok && parsed !== undefined && needsRehash(parsed.cost) }
}

/** Whether a hash of cost is weaker than currentCost in any of its parameters. */
export const needsRehash = (cost: ScryptCost) => cost.N < currentCost.N || cost.r < currentCost.r || cost.p < currentCost.p
