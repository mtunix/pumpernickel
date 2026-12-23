import { readdirSync } from 'node:fs'
import { join, matchesGlob } from 'node:path'
import config from '../vite.config.ts'
import { changedSince, vitestArguments } from './test-related.ts'

test('with files, the tests that reach them (vitest related); with none, those the changes since the base reach', () => {
  expect(vitestArguments(['shared/energy.ts', 'server/body/body.test.ts'], 'dev')).toEqual(['related', '--run', 'shared/energy.ts', 'server/body/body.test.ts'])
  expect(vitestArguments([], 'dev')).toEqual(['run', '--changed', 'dev'])
})

test('the changes are counted from dev, or from origin/dev in a clone without a dev of its own; without either it says so', () => {
  expect(changedSince((ref) => ['dev', 'origin/dev'].includes(ref))).toBe('dev')
  expect(changedSince((ref) => ref === 'origin/dev')).toBe('origin/dev')
  expect(() => changedSince(() => false)).toThrow('Neither dev nor origin/dev is there to compare with: name the files (npm run test:related -- <file>…).')
})

// vitest matches its forceRerunTriggers against absolute paths, so a checkout somewhere (one without dot folders: vitest
// matches with dot: true, node's matchesGlob without).
const runsEverything = (file: string) => (config.test?.forceRerunTriggers ?? []).some((trigger) => matchesGlob(join('/checkout', file), trigger))

test('a change to a migration runs every test, as one to package.json or the config does: the ORM loads them by their path, past what imports what', () => {
  const migrations = ['sqlite', 'postgres'].flatMap((kind) =>
    readdirSync(join(import.meta.dirname, '..', 'server', 'migrations', kind)).map((name) => `server/migrations/${kind}/${name}`),
  )
  expect(['package.json', 'vite.config.ts', ...migrations].filter((file) => !runsEverything(file))).toEqual([])
  expect(runsEverything('server/platform/orm.ts')).toBe(false)
})
