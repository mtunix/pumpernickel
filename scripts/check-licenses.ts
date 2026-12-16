// npm run licenses:check: every npm package the app ships must have a licence that allows distributing the app under
// AGPL-3.0-or-later. It reads only package-lock.json (no node_modules), so CI can run it before or without npm ci.
// What ships: each lockfile entry not marked dev (the server's dependencies and the client's, which the build bundles;
// they all live in "dependencies"). Usage: node scripts/check-licenses.ts [path/to/package-lock.json]
import { readFileSync } from 'node:fs'
import path from 'node:path'

/** SPDX licence ids that can be combined with, and passed on under, AGPL-3.0-or-later. */
export const allowedLicenses: ReadonlySet<string> = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'MPL-2.0',
  'CC0-1.0',
  'CC-BY-4.0',
  'BlueOak-1.0.0',
  'Unlicense',
  'Python-2.0',
  'Zlib',
  'OFL-1.1', // fonts
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
])

type Expression = { license: string; exception?: string } | { and: Expression[] } | { or: Expression[] }

/** Reads an SPDX expression such as "(MIT OR CC0-1.0)" or "Apache-2.0 WITH LLVM-exception"; throws if it isn't one. */
export function parseExpression(text: string): Expression {
  const tokens = text.match(/\(|\)|[^\s()]+/g) ?? []
  let at = 0
  const peek = () => tokens[at]
  // AND, OR and WITH are upper case in SPDX, but some packages write them in lower case.
  const isOperator = (token: string | undefined, operator: string) => token?.toUpperCase() === operator

  function or(): Expression {
    const terms = [and()]
    while (isOperator(peek(), 'OR')) {
      at++
      terms.push(and())
    }
    return terms.length === 1 ? terms[0] : { or: terms }
  }
  function and(): Expression {
    const terms = [withException()]
    while (isOperator(peek(), 'AND')) {
      at++
      terms.push(withException())
    }
    return terms.length === 1 ? terms[0] : { and: terms }
  }
  function withException(): Expression {
    const term = primary()
    if (!isOperator(peek(), 'WITH')) return term
    at++
    const exception = tokens[at++]
    if (!('license' in term) || !exception || ['(', ')'].includes(exception)) throw new Error(`not an SPDX expression: ${text}`)
    return { license: term.license, exception }
  }
  function primary(): Expression {
    const token = tokens[at++]
    if (token === '(') {
      const inner = or()
      if (tokens[at++] !== ')') throw new Error(`not an SPDX expression: ${text}`)
      return inner
    }
    if (!token || token === ')' || ['AND', 'OR', 'WITH'].some((operator) => isOperator(token, operator)))
      throw new Error(`not an SPDX expression: ${text}`)
    return { license: token }
  }

  const expression = or()
  if (at !== tokens.length) throw new Error(`not an SPDX expression: ${text}`)
  return expression
}

function allowedId(id: string, allowed: ReadonlySet<string>) {
  if (allowed.has(id)) return true
  // "LGPL-2.1+" (the old form of "or later"): that version or any later one, so either is enough.
  if (id.endsWith('+')) return allowed.has(id.slice(0, -1)) || allowed.has(`${id.slice(0, -1)}-or-later`)
  return false
}

function allowedExpression(expression: Expression, allowed: ReadonlySet<string>): boolean {
  if ('or' in expression) return expression.or.some((term) => allowedExpression(term, allowed)) // we pick one
  if ('and' in expression) return expression.and.every((term) => allowedExpression(term, allowed)) // all apply
  // An exception (WITH) only grants extra permissions, so it is fine exactly when the licence itself is.
  return allowedId(expression.license, allowed)
}

/** Whether a package with this licence field may ship. Missing, empty or unreadable licences fail. */
export function isAllowed(license: unknown, allowed: ReadonlySet<string> = allowedLicenses) {
  if (typeof license !== 'string' || !license.trim()) return false
  try {
    return allowedExpression(parseExpression(license), allowed)
  } catch {
    return false // e.g. "SEE LICENSE IN LICENSE.txt": someone has to read it
  }
}

// devOptional (a dev package that a shipped one depends on optionally) is not dev: it may ship, so it is checked.
type LockEntry = { name?: string; version?: string; license?: unknown; dev?: boolean; devOptional?: boolean; link?: boolean }

/** The shipped packages of a package-lock.json (v2/v3 "packages") whose licence is not allowed, as `name@version: licence`. */
export function checkLockfile(lockfile: { packages?: Record<string, LockEntry> }, allowed = allowedLicenses) {
  const failures = new Set<string>()
  const shipped = new Set<string>()
  for (const [key, entry] of Object.entries(lockfile.packages ?? {})) {
    // "" is the app itself; dev-only packages don't ship; a link points at a folder that has its own entry.
    if (key === '' || entry.dev || entry.link) continue
    const name = entry.name ?? key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)
    const id = `${name}@${entry.version ?? '?'}`
    shipped.add(id)
    if (!isAllowed(entry.license, allowed))
      failures.add(`${id}: ${typeof entry.license === 'string' && entry.license.trim() ? entry.license : '(no licence)'}`)
  }
  return { checked: shipped.size, failures: [...failures].sort() }
}

if (import.meta.main) {
  const file = process.argv[2] ?? path.join(import.meta.dirname, '..', 'package-lock.json')
  const { checked, failures } = checkLockfile(JSON.parse(readFileSync(file, 'utf8')))
  for (const failure of failures) console.log(failure)
  if (checked === 0) {
    // A lockfile without "packages" (v1, truncated, the wrong file) would otherwise pass with nothing checked.
    console.log(`No packages found in ${file}: is it a package-lock.json of version 2 or 3?`)
    process.exitCode = 1
  } else if (failures.length) {
    console.log(`${failures.length} of ${checked} shipped packages have a licence that is not on the allow-list (scripts/check-licenses.ts).`)
    process.exitCode = 1
  } else {
    console.log(`All ${checked} shipped packages have an allowed licence.`)
  }
}
