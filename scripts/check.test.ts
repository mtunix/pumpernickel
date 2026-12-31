// npm run check (scripts/check.ts): the steps it runs, and what it says of them.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { check, steps, type Step } from './check.ts'

test("its steps are those of CI's job check, so what passes here passes there", () => {
  const ci = readFileSync(path.join(import.meta.dirname, '../.github/workflows/ci.yml'), 'utf8')
  const job = /^ {2}check:\n([\s\S]*?)^ {2}\w[\w-]*:\n/m.exec(ci)![1]
  const commands = [...job.matchAll(/^ +run: (.+)$/gm)].map(([, command]) => command).filter((command) => command !== 'npm ci')
  expect(steps.map(({ command }) => command).sort()).toEqual(commands.sort())
})

const fast: Step = { name: 'Lint', command: 'npm run lint' }
const slow: Step = { name: 'Tests', command: 'npm test', when: 'last' }

test('it passes with a line per step, and none of their output', async () => {
  const said: string[] = []
  const code = await check([fast, slow], { run: async () => ({ code: 0, out: 'noise' }), say: (text) => said.push(text), now: () => 0 })
  expect(code).toBe(0)
  expect(said).toEqual(['✓ Lint (0 s)', '✓ Tests (0 s)', '\nAll 2 checks passed.'])
})

test('a step that fails is shown with its output and command, and the others still run', async () => {
  const said: string[] = []
  const run = async (command: string) => (command === 'npm run lint' ? { code: 1, out: 'x.ts: an error\n' } : { code: 0, out: 'noise' })
  const code = await check([fast, slow], { run, say: (text) => said.push(text), now: () => 0 })
  expect(code).toBe(1)
  expect(said).toEqual(['✗ Lint (0 s)', '✓ Tests (0 s)', '\n--- Lint (npm run lint) ---\nx.ts: an error', '\n1 of 2 checks failed: Lint.'])
})

test('the last step starts once the quick ones are done, beside a long one', async () => {
  const events: string[] = []
  const ms: Record<string, number> = { quick: 5, long: 60, last: 5 }
  const run = async (command: string) => {
    events.push(`start ${command}`)
    await new Promise((resolve) => setTimeout(resolve, ms[command]))
    events.push(`end ${command}`)
    return { code: 0, out: '' }
  }
  const named = (command: string, when?: Step['when']): Step => ({ name: command, command, when })
  await check([named('last', 'last'), named('long', 'long'), named('quick')], { run, say: () => {}, now: () => 0 })
  expect(events).toEqual(['start long', 'start quick', 'end quick', 'start last', 'end last', 'end long'])
})
