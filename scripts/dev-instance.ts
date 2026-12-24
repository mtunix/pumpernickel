// A throwaway instance of the app, to look at (docs/reference/develop.md, "Develop"; the run-app skill in
// .claude/skills/):
//   node scripts/dev-instance.ts [--port N] [--seed] [--no-build] [--keep]
// builds the app into a fresh temporary data folder (not with --no-build: then the checkout's dist/) and serves it with
// server/main.ts as in production, on 127.0.0.1 only, on a free port (or N), with a made-up admin (demo-data.ts's
// person) to sign in as. --seed walks the first run and adds the screenshots' six weeks of made-up data. It prints
// `Ready: <url>`, how to sign in and the folder, then runs until stopped (SIGTERM, Ctrl-C): the server shuts down and
// the folder goes, unless --keep. Whatever stops it first prints `Failed: <why>`.
// None of the shell's settings reach the server (no DATABASE_URL, no AUTH): it never sees real data. The server ends
// with this script, however this script ends (instance-guard.ts); a folder left by one killed anyway goes at the next
// start.
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { demoPerson, demoTimezone } from './demo-data.ts'

const root = join(import.meta.dirname, '..')
const guard = pathToFileURL(join(import.meta.dirname, 'instance-guard.ts')).href
/** An instance's data folder is `<parent>/pumpernickel-instance-<random>`, with its record in instance.json. */
const folderPrefix = 'pumpernickel-instance-'

export type InstanceOptions = { port?: number; seed: boolean; build: boolean; keep: boolean }

const usage = [
  'Usage: node scripts/dev-instance.ts [--port N] [--seed] [--no-build] [--keep]',
  '  --port N     serve on port N (default: a free one)',
  '  --seed       walk the first run and add six weeks of made-up data (scripts/demo-data.ts)',
  "  --no-build   serve the checkout's dist/ as it is, without a build of its own",
  '  --keep       keep the data folder when it stops',
].join('\n')

/** The options of args (process.argv after the script), or what to print and the exit code: --help 0, else 2. */
export function instanceOptions(args: string[]): { options: InstanceOptions } | { exit: number; text: string } {
  let values
  try {
    ;({ values } = parseArgs({
      args,
      options: {
        port: { type: 'string' },
        seed: { type: 'boolean', default: false },
        'no-build': { type: 'boolean', default: false },
        keep: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    }))
  } catch (error) {
    return { exit: 2, text: `${(error as Error).message}\n${usage}` }
  }
  if (values.help) return { exit: 0, text: usage }
  const port = values.port === undefined ? undefined : /^\d+$/.test(values.port) ? Number(values.port) : NaN
  if (port !== undefined && !(port >= 1 && port <= 65535)) return { exit: 2, text: `--port takes a port, 1 to 65535.\n${usage}` }
  return { options: { port, seed: values.seed, build: !values['no-build'], keep: values.keep } }
}

/** Whether port can be listened on, on every address; false while something listens there, on any of them. */
export function portFree(port: number) {
  return new Promise<boolean>((resolve, reject) => {
    const probe = createServer()
    probe.once('error', (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? resolve(false) : reject(error)))
    probe.listen(port, () => probe.close(() => resolve(true)))
  })
}

/**
 * A port nothing listens on now, at random from 20000 to 32767: below the ports the system hands out by itself (to a
 * listen on port 0 and to each connection made: from 32768 on, on Linux; from 49152, elsewhere), so none of those takes
 * it before the server listens, as one did in a test run beside busy others. Only a program that picks the same port
 * on purpose still can.
 */
export async function freePort() {
  for (let tries = 0; tries < 100; tries++) {
    const port = 20_000 + Math.floor(Math.random() * 12_768)
    if (await portFree(port)) return port
  }
  throw new Error('No port from 20000 to 32767 is free: pick one with --port.')
}

/**
 * A process in a record: its pid, and when it started (the 22nd field of /proc/<pid>/stat: clock ticks since boot;
 * none without /proc), so that a later process given the same pid is not taken for it.
 */
type Recorded = { pid: number; start?: number }
/**
 * An instance's record in its folder (instance.json): the script that started it, its server once started, its
 * build's process group while it builds (the group's id is its first process's pid), and whether it is kept.
 */
type InstanceRecord = { script: Recorded; server?: Recorded; build?: Recorded; keep: boolean }

/** The state (Z: a zombie, ended but not yet collected), process group and start time of process pid; none without /proc or once gone. */
function procStat(pid: number) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ') // from the 3rd: past the name, which may hold spaces
    return { state: fields[0], group: Number(fields[2]), start: Number(fields[19]) }
  } catch {
    return undefined
  }
}

/** process as a record holds it: with when it started. */
function recorded(pid: number): Recorded {
  return { pid, start: procStat(pid)?.start }
}

/** Whether a signal reaches target (a pid; a process group's id, negated): EPERM, it is there, another user's. */
function reaches(target: number) {
  try {
    process.kill(target, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Whether the process recorded runs: its pid, not a zombie, and (recorded with one) the same start time. */
function alive({ pid, start }: Recorded) {
  if (!reaches(pid)) return false
  const stat = procStat(pid)
  if (!stat) return true // no /proc (macOS), or it ended just now: taken as running, so its folder stays
  return stat.state !== 'Z' && (start === undefined || stat.start === start)
}

/**
 * Whether the process group recorded runs: a process of it that is not a zombie. Its id is no new process's pid
 * while any process of it is there; but once it ended, a process given that pid later leads a group of the same id:
 * that one has another start time.
 */
function groupAlive({ pid, start }: Recorded) {
  if (!reaches(-pid)) return false
  const leader = procStat(pid)
  if (leader && start !== undefined && leader.start !== start) return false
  let pids: string[]
  try {
    pids = readdirSync('/proc').filter((name) => /^\d+$/.test(name))
  } catch {
    return true // no /proc (macOS)
  }
  return pids.some((name) => {
    const stat = procStat(Number(name))
    return stat !== undefined && stat.group === pid && stat.state !== 'Z'
  })
}

/** A pid as a record holds it: { pid, start? }, or a bare pid (records written before the start times). */
function recordedProcess(value: unknown): Recorded | undefined {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? { pid: value } : undefined
  if (typeof value !== 'object' || value === null) return undefined
  const { pid, start } = value as Record<string, unknown>
  if (!(typeof pid === 'number' && Number.isInteger(pid) && pid > 0)) return undefined
  if (start !== undefined && typeof start !== 'number') return undefined
  return { pid, start }
}

/** The record in dir's instance.json; none when there is none, or it can't be read as one (never an error). */
function readRecord(dir: string): InstanceRecord | undefined {
  let value: unknown
  try {
    value = JSON.parse(readFileSync(join(dir, 'instance.json'), 'utf8'))
  } catch {
    return undefined
  }
  if (typeof value !== 'object' || value === null) return undefined
  const fields = value as Record<string, unknown>
  const script = recordedProcess(fields.script)
  const server = fields.server === undefined ? undefined : recordedProcess(fields.server)
  const build = fields.build === undefined ? undefined : recordedProcess(fields.build)
  if (!script || typeof fields.keep !== 'boolean') return undefined
  if ((fields.server !== undefined && !server) || (fields.build !== undefined && !build)) return undefined
  return { script, server, build, keep: fields.keep }
}

/**
 * Removes the data folders in parent of instances that are gone: their script, server and build have ended (killed
 * with SIGKILL, say, which leaves no time to clean up). A kept folder stays, and so does one without a record it can
 * read (not one of these, or one being made). The folders removed. Pids are this pid namespace's: an instance in a
 * sandbox of its own (another namespace) sharing this temporary folder needs a TMPDIR of its own.
 */
export function sweepInstances(parent: string) {
  const removed: string[] = []
  for (const name of readdirSync(parent)) {
    if (!name.startsWith(folderPrefix)) continue
    const dir = join(parent, name)
    const record = readRecord(dir)
    if (!record || record.keep) continue
    if (alive(record.script) || (record.server && alive(record.server)) || (record.build && groupAlive(record.build))) continue
    rmSync(dir, { recursive: true, force: true })
    removed.push(dir)
  }
  return removed
}

/**
 * The server's environment: of the shell's, only PATH and HOME; 127.0.0.1 only, the data in dir, the built app in
 * client (none: the checkout's dist/), no food import (it downloads about 1.5 GB), no rate limits, the demo's time
 * zone and its person as the admin.
 */
function instanceEnv(port: number, dir: string, client: string | undefined, shell: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...(shell.PATH !== undefined && { PATH: shell.PATH }),
    ...(shell.HOME !== undefined && { HOME: shell.HOME }),
    LISTEN_ADDRESS: '127.0.0.1',
    DB_PATH: join(dir, 'training.db'),
    ...(client !== undefined && { CLIENT_DIR: client }),
    PORT: String(port),
    PUBLIC_URL: `http://localhost:${port}`,
    TZ: demoTimezone,
    FOOD_IMPORT: 'off',
    RATE_LIMIT: 'off',
    ADMIN_USERNAME: demoPerson.username,
    ADMIN_PASSWORD: demoPerson.password,
  }
}

export type Instance = {
  url: string
  /** The data folder: training.db, server.log (what the server writes), instance.json, and the build in client/. */
  dir: string
  /** The server's process. */
  pid: number
  /** The server's environment, for the command line (server/cli.ts) on its data. */
  env: NodeJS.ProcessEnv
  /** Whether the server has ended (and its folder gone, unless kept). */
  readonly ended: boolean
  /** The server's exit code (null: killed by a signal), once it ended and its data folder went (unless kept). */
  exited: Promise<number | null>
  /** Ends the server (SIGTERM, then SIGKILL after the grace time) and waits for exited. */
  stop(): Promise<void>
}

export type StartOptions = {
  port: number
  /** Keeps the data folder when the instance ends, also when it fails. */
  keep?: boolean
  /** The shell's environment (instanceEnv takes PATH and HOME from it). */
  env?: NodeJS.ProcessEnv
  /** The build's command, run in the repository's root with --outDir <folder>/client added; none: serve dist/. */
  build?: string[]
  /** The server's script, run by Node in the repository's root with instance-guard.ts preloaded. */
  server?: string
  /** Where the data folder is made (and stale ones swept). */
  parent?: string
  /** How long stop waits after SIGTERM before SIGKILL. */
  graceMs?: number
  /** How long the start waits for /api/health. */
  timeoutMs?: number
}

/** Runs command with args; its output only when it fails. Its own process group, ended as a whole by end(). */
function runBuild(command: string[], args: string[]) {
  const [program, ...rest] = command
  const child = spawn(program, [...rest, ...args], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  const done = new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => (code === 0 ? resolve() : reject(new Error(`The build failed (exit code ${code}):\n${output}`))))
  })
  // A group of its own, ended as a whole: npm passes no signal on to the vite it runs.
  const end = () => {
    try {
      process.kill(-child.pid!, 'SIGTERM')
    } catch {
      // gone already
    }
  }
  return { pid: child.pid, done, end }
}

/**
 * Starts an instance: sweeps the folders of instances that are gone, makes a fresh data folder, builds the app into
 * it (with build), then starts the server on 127.0.0.1:port and waits until /api/health answers. The server's output
 * goes to server.log in the folder, its errors to stderr too. However it ends (stopped, by itself, this process
 * exiting, or this process killed: instance-guard.ts) the server and the build end and the folder goes, unless keep.
 * Refused, leaving nothing, when the port is in use, the build fails, or the server ends or stays silent first.
 */
export async function startInstance({
  port,
  keep = false,
  env = process.env,
  build,
  server = 'server/main.ts',
  parent = tmpdir(),
  graceMs = 10_000,
  timeoutMs = 120_000, // a fresh database's migrations, on a busy machine
}: StartOptions): Promise<Instance> {
  if (!(await portFree(port))) throw new Error(`Port ${port} is in use: pick another, or leave --port out for a free one.`)
  sweepInstances(parent)
  const dir = mkdtempSync(join(parent, folderPrefix))
  const script = recorded(process.pid)
  const record = (fields: Omit<InstanceRecord, 'keep' | 'script'>) => writeFileSync(join(dir, 'instance.json'), JSON.stringify({ script, ...fields, keep }))
  record({})
  const remove = () => {
    if (!keep) rmSync(dir, { recursive: true, force: true })
  }
  const running: { build?: ReturnType<typeof runBuild>; server?: ChildProcess } = {}
  // This process ending first (an error, process.exit, a signal before the server is ready) takes the build, the
  // server and the folder with it.
  const onExit = () => {
    running.build?.end()
    running.server?.kill('SIGKILL')
    remove()
  }
  process.on('exit', onExit)
  const fail = (error: unknown) => {
    process.off('exit', onExit)
    remove()
    return error
  }

  let client: string | undefined
  if (build) {
    client = join(dir, 'client')
    running.build = runBuild(build, ['--outDir', client])
    // Its group: it runs on when this process is killed with SIGKILL, and its folder stays until it ended.
    if (running.build.pid !== undefined) record({ build: recorded(running.build.pid) })
    try {
      await running.build.done
    } catch (error) {
      throw fail(error)
    }
    running.build = undefined
    if (!(await portFree(port))) throw fail(new Error(`Port ${port} was taken during the build: start again.`))
  }

  const url = `http://localhost:${port}`
  const serverEnv = instanceEnv(port, dir, client, env)
  const log = createWriteStream(join(dir, 'server.log'))
  // stdin a pipe from this process, which the system closes when this process ends: instance-guard.ts stops the
  // server then, also when this process is killed with SIGKILL.
  const started = spawn(process.execPath, ['--import', guard, server], { cwd: root, env: serverEnv, stdio: ['pipe', 'pipe', 'pipe'] })
  running.server = started
  started.stdout.pipe(log, { end: false })
  started.stderr.pipe(log, { end: false })
  started.stderr.pipe(process.stderr, { end: false })
  started.once('error', (error) => console.error(`The server could not be started: ${error.message}`)) // then 'close'
  record(started.pid === undefined ? {} : { server: recorded(started.pid) })
  let ended = false
  // 'close': the process ended (or never started) and its output is all in the log.
  const exited = new Promise<number | null>((resolve) =>
    started.once('close', (code) => {
      process.off('exit', onExit)
      log.end(() => {
        remove()
        ended = true
        resolve(code)
      })
    }),
  )
  const stop = async () => {
    if (!ended) {
      started.kill('SIGTERM')
      const kill = setTimeout(() => started.kill('SIGKILL'), graceMs)
      await exited
      clearTimeout(kill)
    }
  }
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const answered = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2_000) }).then(
      (response) => response.ok,
      () => false,
    )
    // (An answer once the server has ended is another's, that took the port meanwhile.)
    if (answered && !ended) break
    if (ended) throw new Error(`The server ended (exit code ${await exited}) before it answered: its errors are above.`)
    if (Date.now() > deadline) {
      await stop()
      throw new Error(`The server did not answer within ${timeoutMs / 1000} s.`)
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  return {
    url,
    dir,
    pid: started.pid!,
    env: serverEnv,
    get ended() {
      return ended
    },
    exited,
    stop,
  }
}

const execute = promisify(execFile)

/** Walks the first run and adds the made-up data (demo-data.ts) in a headless Chromium; the training day it ends on. */
async function seed(url: string) {
  const started = Date.now()
  console.log('Adding six weeks of made-up data …')
  const { chromium } = await import('@playwright/test')
  const { phone } = await import('./phone.ts')
  const { seedDemoData } = await import('./demo-data.ts')
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ ...phone, baseURL: url })).newPage()
    const { trainingDay } = await seedDemoData(page)
    console.log(`Added in ${Math.round((Date.now() - started) / 1000)} s.`)
    return trainingDay
  } finally {
    await browser.close()
  }
}

/** A one-time sign-in link for the demo person (server/cli.ts login-link, on the instance's data). */
async function loginLink(instance: Instance) {
  const { stdout } = await execute(process.execPath, ['server/cli.ts', 'login-link', demoPerson.username], { cwd: root, env: instance.env })
  const link = stdout.match(/\S+\/login\/link\?token=\S+/)?.[0]
  if (!link) throw new Error(`login-link printed no link:\n${stdout}`)
  return link
}

/** What main does that the tests replace (with fakes: no npm, no browser, no real server). */
export type MainParts = {
  buildCommand?: string[]
  server?: string
  parent?: string
  seed?: (url: string) => Promise<string>
  loginLink?: (instance: Instance) => Promise<string>
}

/** The script: its exit code. Every way it fails or is stopped before it is ready prints `Failed: <why>` first. */
export async function run(args: string[], parts: MainParts = {}) {
  try {
    return await main(args, parts)
  } catch (error) {
    console.error(`Failed: ${(error as Error).message}`)
    return 1
  }
}

async function main(args: string[], parts: MainParts) {
  const parsed = instanceOptions(args)
  if ('exit' in parsed) {
    if (parsed.exit === 0) console.log(parsed.text)
    else console.error(`Failed: ${parsed.text}`)
    return parsed.exit
  }
  const { port, seed: seeding, build: building, keep } = parsed.options
  if (!building && !existsSync(join(root, 'dist', 'index.html'))) throw new Error('There is no build in dist/: leave --no-build out (or npm run build).')
  // Stopped once ready: the server shuts down and the folder goes (exit 0). Before that (the build, the start, the
  // seeding, the link), this process exits at once (exit 1), and startInstance's exit handler takes the build, the
  // server and the folder with it.
  const running: { instance?: Instance; ready: boolean; stopping: boolean } = { ready: false, stopping: false }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(signal, () => {
      if (running.stopping) return
      running.stopping = true
      if (running.ready) void running.instance?.stop()
      else {
        console.error(`Failed: stopped (${signal}) before the server was ready.`)
        process.exit(1)
      }
    })
  if (building) console.log('Building the app into the data folder …')
  const started = Date.now()
  const instance = await startInstance({
    port: port ?? (await freePort()),
    keep,
    build: building ? (parts.buildCommand ?? ['npm', 'run', 'build', '--']) : undefined,
    server: parts.server,
    parent: parts.parent,
  })
  running.instance = instance
  if (building) console.log(`Built and started in ${Math.round((Date.now() - started) / 1000)} s.`)
  let trainingDay: string | undefined
  let link: string
  try {
    if (seeding) trainingDay = await (parts.seed ?? seed)(instance.url)
    link = await (parts.loginLink ?? loginLink)(instance)
    // (Ended meanwhile: whatever answered was another server, that took the port.)
    if (instance.ended) throw new Error(`The server ended (exit code ${await instance.exited}) before it was ready: its errors are above.`)
  } catch (error) {
    await instance.stop()
    throw error
  }
  const training = `${instance.url}/training${trainingDay ? `?date=${trainingDay}` : ''}`
  const shot = join(tmpdir(), `pumpernickel-shot-${new URL(instance.url).port}.png`)
  running.ready = true
  console.log(
    [
      `Ready: ${instance.url}`,
      `  Sign in:  ${demoPerson.username}, password "${demoPerson.password}"`,
      `            or once, within 15 minutes: ${link}`,
      `  Data:     ${seeding ? `made up: six weeks, the first run done; ${trainingDay} a training day under way` : 'none: signing in starts the first run'}`,
      `  Folder:   ${instance.dir} (server.log; ${keep ? 'kept' : 'removed'} when this stops)`,
      `  Look:     node scripts/shot.ts '${training}' '${shot}'`, // quoted: zsh takes the ? of ?date= for a pattern
      `  Stop:     kill ${process.pid} (the server, pid ${instance.pid}, stops with it), or Ctrl-C`,
    ].join('\n'),
  )
  const code = await instance.exited
  if (running.stopping) {
    console.log(keep ? `Stopped; the data is still in ${instance.dir}.` : 'Stopped; the data folder is gone.')
    return 0
  }
  console.error(`Failed: the server ended by itself (exit code ${code}): its errors are above.`)
  return 1
}

// Run as a script (not when a test imports it).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await run(process.argv.slice(2))
