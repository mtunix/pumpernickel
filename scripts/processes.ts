// What the scripts ask of processes that may be gone, by pid: whether one is there and, on Linux, what /proc says of it.
// Without /proc (macOS) the answer is undefined; what to do then, and what counts as still running, each caller decides.
// Node's own modules only: every vitest run loads it (test-lock.ts).
import { readdirSync, readFileSync } from 'node:fs'

/** Whether process pid is there (a process group: its id, negated), a zombie too, and another user's: a signal to it is refused with EPERM. */
export function isThere(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Process pid's state (Z: a zombie, ended but not yet collected), process group, and when it started, in clock ticks
 * after boot: with the pid that names one process, as a pid may be taken again, but not with the same start. Undefined
 * without /proc or once it is gone.
 */
export function processStat(pid: number) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ') // from the 3rd: past the name, which may hold any
    return { state: fields[0], group: Number(fields[2]), start: Number(fields[19]) }
  } catch {
    return undefined
  }
}

/** Process pid's program and arguments; undefined without /proc or once it is gone. */
export function commandLine(pid: number) {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')
  } catch {
    return undefined
  }
}

/** The pids of all processes; undefined without /proc. */
export function allPids() {
  try {
    return readdirSync('/proc')
      .filter((name) => /^\d+$/.test(name))
      .map(Number)
  } catch {
    return undefined
  }
}
