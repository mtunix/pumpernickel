import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import setup, { takeTestLock, vitestRunning } from './test-lock.ts'

function lockPath() {
  const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-test-lock-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'tests.lock')
}

const holder = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as { pid: number; cwd: string }
const another = { pid: 4242, cwd: '/home/someone/pumpernickel-worktree', since: '2026-12-18T14:02:00.000Z' }

test('with no other run, the lock is taken at once and says whose it is; the release frees it', async () => {
  const path = lockPath()
  const said: string[] = []
  const release = await takeTestLock({ path, say: (text) => said.push(text), sleep: async () => expect.fail('waited') })
  expect(holder(path)).toMatchObject({ pid: process.pid, cwd: process.cwd() })
  expect(said).toEqual([])
  release()
  expect(existsSync(path)).toBe(false)
})

test('while another run holds it: waits, saying for whom, and takes it once that run is over', async () => {
  const path = lockPath()
  writeFileSync(path, JSON.stringify(another))
  const said: string[] = []
  let waits = 0
  const release = await takeTestLock({
    path,
    isRunning: (pid) => pid === another.pid,
    say: (text) => said.push(text),
    sleep: async () => {
      waits++
      if (waits === 3) rmSync(path) // the other run is over
    },
  })
  expect(waits).toBe(3)
  expect(said).toHaveLength(1) // once, not at each look
  expect(said[0]).toContain(another.cwd)
  expect(said[0]).toContain(String(another.pid))
  expect(holder(path).pid).toBe(process.pid)
  release()
})

test('a lock left by a run that is gone (killed) is taken over without waiting', async () => {
  const path = lockPath()
  writeFileSync(path, JSON.stringify(another))
  const release = await takeTestLock({ path, isRunning: () => false, say: () => {}, sleep: async () => expect.fail('waited') })
  expect(holder(path).pid).toBe(process.pid)
  release()
})

test("the release leaves a lock that isn't this run's alone", async () => {
  const path = lockPath()
  const release = await takeTestLock({ path })
  writeFileSync(path, JSON.stringify(another)) // taken over meanwhile (this run looked gone)
  release()
  expect(holder(path).pid).toBe(another.pid)
})

test('the global setup takes no lock in watch mode, nor with TEST_LOCK=off', async () => {
  // (This run holds the real lock: taking it here would wait for the run itself, until the test times out.)
  expect(await setup({ vitest: { config: { watch: true } } })).toBeUndefined()
  vi.stubEnv('TEST_LOCK', 'off')
  expect(await setup({ vitest: { config: { watch: false } } })).toBeUndefined()
})

// What a lock's pid is, on Linux (/proc): elsewhere any process there counts.
describe.runIf(existsSync('/proc/self/cmdline'))('whose a pid is', () => {
  test('a vitest run is one (this run: the process the test files run under)', () => {
    expect(vitestRunning(process.ppid)).toBe(true)
  })

  test("a process that only names vitest (a shell running `npx vitest run`) or none at all isn't one", async () => {
    const shell = spawn('sh', ['-c', 'sleep 30 # npx vitest run'])
    onTestFinished(() => void shell.kill())
    await new Promise((resolve) => shell.once('spawn', resolve))
    expect(vitestRunning(shell.pid!)).toBe(false)
    const exited = spawn('true')
    await new Promise((resolve) => exited.once('exit', resolve))
    expect(vitestRunning(exited.pid!)).toBe(false)
  })
})
