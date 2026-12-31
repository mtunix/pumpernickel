// npm run check: everything CI's job check runs (.github/workflows/ci.yml), in one go, before a commit. A line per step
// as it ends, and at the end the output of those that failed only. The quick ones run side by side, then the tests,
// which use every core; the figures, long but on a few cores, run beside them all.
import { spawn } from 'node:child_process'

/** when: a long step runs beside all others; the last ones start once the quick ones (without it) are done. */
export type Step = { name: string; command: string; when?: 'long' | 'last' }

export const steps: Step[] = [
  { name: 'Types', command: 'npm run typecheck' },
  { name: 'Lint', command: 'npm run lint' },
  { name: 'Formatting', command: 'npm run format:check' },
  { name: 'Exercise figures', command: 'npm run figures:check', when: 'long' },
  { name: 'Licences', command: 'npm run licenses:check' },
  { name: 'Migrations', command: 'npm run migrations -- check' },
  { name: 'Tests', command: 'npm test', when: 'last' },
]

export type CheckDeps = {
  run: (command: string) => Promise<{ code: number; out: string }>
  say: (text: string) => void
  /** The time in ms. */
  now: () => number
}

/** Runs the steps, all of them also when one fails; the exit code. */
export async function check(steps: Step[], { run, say, now }: CheckDeps): Promise<number> {
  const failed: { step: Step; out: string }[] = []
  const runStep = async (step: Step) => {
    const start = now()
    const { code, out } = await run(step.command)
    say(`${code === 0 ? '✓' : '✗'} ${step.name} (${Math.round((now() - start) / 1000)} s)`)
    if (code !== 0) failed.push({ step, out })
  }
  const start = (when?: Step['when']) => Promise.all(steps.filter((step) => step.when === when).map(runStep))
  const long = start('long')
  await start()
  await start('last')
  await long
  for (const { step, out } of failed) say(`\n--- ${step.name} (${step.command}) ---\n${out.trimEnd()}`)
  const names = failed.map(({ step }) => step.name).join(', ')
  say(failed.length ? `\n${failed.length} of ${steps.length} checks failed: ${names}.` : `\nAll ${steps.length} checks passed.`)
  return failed.length ? 1 : 0
}

/** Runs a command line, its output gathered; what the test lock says of a wait is shown at once (scripts/test-lock.ts). */
const runCommand: CheckDeps['run'] = (command) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const take = (chunk: string) => {
      out += chunk
      for (const line of chunk.split('\n')) if (line.startsWith('Waiting for the tests')) console.log(line)
    }
    child.stdout.setEncoding('utf8').on('data', take)
    child.stderr.setEncoding('utf8').on('data', take)
    child.on('error', reject)
    child.on('close', (code) => resolve({ code: code ?? 1, out }))
  })

if (import.meta.main) process.exitCode = await check(steps, { run: runCommand, say: (text) => console.log(text), now: () => Date.now() })
