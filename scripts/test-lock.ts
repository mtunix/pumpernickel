// Test runs on this machine take turns (vite.config.ts: the global setup of every vitest run, `npm test` and
// `npx vitest run <file>` alike, from any checkout or worktree): the suite is CPU-bound, and two at once took each
// nearly twice as long (and made slow machines' timing-sensitive tests fail). A run that finds another going waits for
// it, saying whose it is (the directory and pid), then runs.
//
// The lock is a file, /tmp/pumpernickel-tests.lock (not os.tmpdir(): a TMPDIR of a session's own would not be shared),
// holding the run's pid, directory and start. It is made whole and linked into place, which fails while it exists; the
// run's end removes it (and so does the process's exit, e.g. Ctrl+C). A lock whose run is gone (killed: no such
// process, or on Linux a process that isn't vitest, its pid used again) is taken over.
// No lock in watch mode (it would hold it for the whole session) or with TEST_LOCK=off.
import { randomUUID } from 'node:crypto'
import { linkSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

type Holder = { pid: number; cwd: string; since: string }

export type TestLockOptions = {
  path?: string
  pollMs?: number
  isRunning?: (pid: number) => boolean
  sleep?: (ms: number) => Promise<void>
  say?: (text: string) => void
}

export const testLockPath = join(process.platform === 'win32' ? tmpdir() : '/tmp', 'pumpernickel-tests.lock')

/** Whether pid is a vitest run still going. */
export function vitestRunning(pid: number) {
  try {
    process.kill(pid, 0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false // EPERM: there, another user's
  }
  try {
    // The program run is vitest (node …/.bin/vitest or …/vitest.mjs), not a command that only names it (sh -c "npx vitest").
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8')
      .split('\0')
      .slice(0, 2)
      .some((arg) => /(^|[\\/])vitest(\.mjs)?$/.test(arg))
  } catch {
    return true // no /proc (macOS): the process is there
  }
}

function read(path: string): { text: string; holder?: Holder } | undefined {
  try {
    const text = readFileSync(path, 'utf8')
    try {
      return { text, holder: JSON.parse(text) as Holder }
    } catch {
      return { text } // not one of ours: taken over
    }
  } catch {
    return undefined // gone meanwhile
  }
}

/** The lock, once no other run holds it; the function returned frees it. */
export async function takeTestLock({
  path = testLockPath,
  pollMs = 1_000,
  isRunning = vitestRunning,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  say = (text) => console.log(text),
}: TestLockOptions = {}): Promise<() => void> {
  const mine: Holder = { pid: process.pid, cwd: process.cwd(), since: new Date().toISOString() }
  const text = JSON.stringify(mine)
  let told = false
  for (;;) {
    const aside = `${path}.${randomUUID()}`
    writeFileSync(aside, text)
    try {
      linkSync(aside, path)
      return () => {
        if (read(path)?.text === text) rmSync(path, { force: true })
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    } finally {
      unlinkSync(aside)
    }
    const found = read(path)
    if (!found) continue
    if (!found.holder || !isRunning(found.holder.pid)) {
      if (read(path)?.text === found.text) rmSync(path, { force: true }) // its run is gone
      continue
    }
    if (!told) {
      const { pid, cwd, since } = found.holder
      say(
        `Waiting for the tests running in ${cwd} (pid ${pid}, since ${since}): test runs on this machine take turns (scripts/test-lock.ts; TEST_LOCK=off runs at once).`,
      )
      told = true
    }
    await sleep(pollMs)
  }
}

/** Vitest's global setup: the lock for the run, freed at its end. */
export default async function setup(project: { vitest: { config: { watch: boolean } } }) {
  if (project.vitest.config.watch || process.env.TEST_LOCK === 'off') return undefined
  const release = await takeTestLock()
  process.once('exit', release)
  return () => {
    process.off('exit', release)
    release()
  }
}
