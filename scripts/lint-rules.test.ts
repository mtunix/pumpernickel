// The repository's own lint rules (eslint.config.js): that they catch what they are for, and that the list of files
// still breaking one (eslint-exemptions.ts) says exactly what is left.
import path from 'node:path'
import { ESLint } from 'eslint'
import { doubleCast, doubleCastExemptions } from '../eslint-exemptions.ts'

const cwd = path.join(import.meta.dirname, '..')
const rulesBroken = async (text: string, filePath: string) => {
  const [result] = await new ESLint({ cwd }).lintText(text, { filePath })
  return result.messages.map(({ ruleId }) => ruleId)
}

test('a cast through unknown is refused in the code, not in tests', async () => {
  const cast = 'export const x = 1 as unknown as string\n'
  expect(await rulesBroken(cast, 'server/diary/made-up.ts')).toEqual(['no-restricted-syntax'])
  expect(await rulesBroken(cast, 'client/diary/MadeUp.tsx')).toEqual(['no-restricted-syntax'])
  for (const file of ['server/diary/made-up.test.ts', 'server/testing/made-up.ts', 'e2e/made-up.ts']) expect(await rulesBroken(cast, file)).toEqual([])
})

test('a fixed wait is refused in the end-to-end tests', async () => {
  const wait = 'export const f = (page: { waitForTimeout(ms: number): void }) => page.waitForTimeout(500)\n'
  expect(await rulesBroken(wait, 'e2e/made-up.spec.ts')).toEqual(['no-restricted-properties'])
  expect(await rulesBroken(wait, 'standalone/e2e/made-up.spec.ts')).toEqual(['no-restricted-properties'])
})

test('the files that may cast through unknown have as many such casts as the list says: it only shrinks', async () => {
  const eslint = new ESLint({ cwd, overrideConfig: { files: ['**/*.{ts,tsx}'], rules: { 'no-restricted-syntax': ['error', doubleCast] } } })
  const results = await eslint.lintFiles(Object.keys(doubleCastExemptions))
  const counts = results.map(({ filePath, messages }) => [
    path.relative(cwd, filePath).replaceAll(path.sep, '/'),
    messages.filter(({ ruleId }) => ruleId === 'no-restricted-syntax').length,
  ])
  expect(Object.fromEntries(counts)).toEqual(doubleCastExemptions)
})
