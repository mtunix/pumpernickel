// npm run test:related [file…]: the tests a change reaches, for the inner loop (the whole suite, npm test, before a
// commit). With files, `vitest related`: the test files that import one of them, directly or through other files, in
// both projects (server and client), and the test files named; every test file of a project when one of them is a file
// every test there loads (vite.config.ts, a setup file, the global setup scripts/test-lock.ts). With no file, the same
// for the files changed against dev (`vitest run --changed`): committed since the branch left dev, staged, unstaged
// and new. A run like any other: through the test lock, once the run before it is over.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

/** The branch the changes are counted from when no file is given: dev, or origin/dev in a clone without a dev. */
export function changedSince(has: (ref: string) => boolean): string {
  const base = ['dev', 'origin/dev'].find(has)
  if (!base) throw new Error('Neither dev nor origin/dev is there to compare with: name the files (npm run test:related -- <file>…).')
  return base
}

/** vitest's arguments for test:related's files (none: the files changed since base). */
export function vitestArguments(files: string[], base: string): string[] {
  return files.length > 0 ? ['related', '--run', ...files] : ['run', '--changed', base]
}

if (import.meta.main) {
  const files = process.argv.slice(2)
  const has = (ref: string) => spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { stdio: 'ignore' }).status === 0
  let base = ''
  try {
    if (files.length === 0) base = changedSince(has)
  } catch (error) {
    console.error((error as Error).message)
    process.exit(2)
  }
  // vitest itself, so that the test lock knows the run as one (scripts/test-lock.ts, vitestRunning).
  const vitest = join(import.meta.dirname, '..', 'node_modules', 'vitest', 'vitest.mjs')
  process.exit(spawnSync(process.execPath, [vitest, ...vitestArguments(files, base)], { stdio: 'inherit' }).status ?? 1)
}
