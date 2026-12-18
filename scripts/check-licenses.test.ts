import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import lockfile from '../package-lock.json' with { type: 'json' }
import { checkLockfile, isAllowed, parseExpression } from './check-licenses.ts'

test('single licences: on the allow-list or not', () => {
  for (const license of ['MIT', 'ISC', 'BSD-3-Clause', '0BSD', 'Apache-2.0', 'OFL-1.1', 'AGPL-3.0-or-later', 'LGPL-3.0-only'])
    expect(isAllowed(license), license).toBe(true)
  for (const license of ['GPL-2.0-only', 'LGPL-2.1-only', 'SSPL-1.0', 'BUSL-1.1', 'CC-BY-NC-4.0', 'mit', 'LicenseRef-Proprietary'])
    expect(isAllowed(license), license).toBe(false)
})

test('a missing, empty or unreadable licence fails', () => {
  expect(isAllowed(undefined)).toBe(false)
  expect(isAllowed('')).toBe(false)
  expect(isAllowed('  ')).toBe(false)
  expect(isAllowed({ type: 'MIT' })).toBe(false)
  expect(isAllowed('SEE LICENSE IN LICENSE.txt')).toBe(false)
  expect(isAllowed('(MIT')).toBe(false)
  expect(isAllowed('MIT OR')).toBe(false)
  expect(isAllowed('MIT AND OR ISC')).toBe(false)
})

test('OR passes if any choice is allowed, AND only if all are', () => {
  expect(isAllowed('(MIT OR CC0-1.0)')).toBe(true)
  expect(isAllowed('GPL-2.0-only OR MIT')).toBe(true)
  expect(isAllowed('SSPL-1.0 OR BUSL-1.1')).toBe(false)
  expect(isAllowed('MIT AND ISC')).toBe(true)
  expect(isAllowed('MIT AND GPL-2.0-only')).toBe(false)
  expect(isAllowed('mit or GPL-2.0-only')).toBe(false) // licence ids are exact; only the operators may be lower case
  expect(isAllowed('MIT or GPL-2.0-only')).toBe(true)
})

test('AND binds tighter than OR, and parentheses group', () => {
  expect(parseExpression('MIT OR ISC AND GPL-2.0-only')).toEqual({ or: [{ license: 'MIT' }, { and: [{ license: 'ISC' }, { license: 'GPL-2.0-only' }] }] })
  expect(isAllowed('GPL-2.0-only OR ISC AND MIT')).toBe(true)
  expect(isAllowed('(GPL-2.0-only OR ISC) AND MIT')).toBe(true)
  expect(isAllowed('(GPL-2.0-only OR SSPL-1.0) AND MIT')).toBe(false)
  expect(isAllowed('((MIT AND (ISC OR GPL-2.0-only)))')).toBe(true)
})

test('WITH: an exception only adds permissions, so the licence it is attached to decides', () => {
  expect(parseExpression('Apache-2.0 WITH LLVM-exception')).toEqual({ license: 'Apache-2.0', exception: 'LLVM-exception' })
  expect(isAllowed('Apache-2.0 WITH LLVM-exception')).toBe(true)
  expect(isAllowed('GPL-2.0-only WITH Classpath-exception-2.0')).toBe(false)
  expect(isAllowed('(GPL-2.0-only WITH Classpath-exception-2.0) OR MIT')).toBe(true)
  expect(isAllowed('MIT WITH')).toBe(false)
  expect(isAllowed('(MIT OR ISC) WITH LLVM-exception')).toBe(false)
})

test('the old "+" means that version or later', () => {
  expect(isAllowed('LGPL-2.1+')).toBe(true)
  expect(isAllowed('Apache-2.0+')).toBe(true)
  expect(isAllowed('GPL-2.0+')).toBe(false)
})

test('only shipped packages count: dev packages and the app itself are skipped', () => {
  const result = checkLockfile({
    packages: {
      '': { name: 'pumpernickel', version: '0.1.0', license: 'AGPL-3.0-or-later' },
      'node_modules/express': { version: '5.3.0', license: 'MIT' },
      'node_modules/a/node_modules/nested': { version: '1.0.0', license: 'GPL-2.0-only' },
      'node_modules/no-licence': { version: '2.0.0' },
      'node_modules/build-tool': { version: '3.0.0', license: 'SSPL-1.0', dev: true },
      'node_modules/types-too': { version: '4.0.0', license: 'BUSL-1.1', devOptional: true },
    },
  })
  expect(result).toEqual({
    checked: 4,
    failures: ['nested@1.0.0: GPL-2.0-only', 'no-licence@2.0.0: (no licence)', 'types-too@4.0.0: BUSL-1.1'],
  })
})

test('the current package-lock.json passes', () => {
  expect(checkLockfile(lockfile).failures).toEqual([])
})

test('the command lists the failures, counts them and exits with 1', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'licenses-'))
  const file = path.join(dir, 'package-lock.json')
  const script = path.join(import.meta.dirname, 'check-licenses.ts')
  writeFileSync(
    file,
    JSON.stringify({ packages: { 'node_modules/bad': { version: '1.0.0', license: 'SSPL-1.0' }, 'node_modules/ok': { version: '1.0.0', license: 'MIT' } } }),
  )
  const failing = spawnSync(process.execPath, [script, file], { encoding: 'utf8' })
  expect(failing.status).toBe(1)
  expect(failing.stdout).toBe('bad@1.0.0: SSPL-1.0\n1 of 2 shipped packages have a licence that is not on the allow-list (scripts/check-licenses.ts).\n')

  writeFileSync(file, JSON.stringify({ packages: { 'node_modules/ok': { version: '1.0.0', license: 'MIT' } } }))
  const passing = spawnSync(process.execPath, [script, file], { encoding: 'utf8' })
  expect(passing.status).toBe(0)
  expect(passing.stdout).toBe('All 1 shipped packages have an allowed licence.\n')

  writeFileSync(file, JSON.stringify({ lockfileVersion: 1, dependencies: { ok: { version: '1.0.0' } } }))
  const empty = spawnSync(process.execPath, [script, file], { encoding: 'utf8' })
  expect(empty.status).toBe(1)
  expect(empty.stdout).toBe(`No packages found in ${file}: is it a package-lock.json of version 2 or 3?\n`)
})
