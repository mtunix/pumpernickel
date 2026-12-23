// Deploys an image of a commit on dev to a host that runs the app with Docker Compose, pinned to that commit in the
// host's docker-compose.override.yml (docs/reference/develop.md, "Develop"):
//   node scripts/deploy.ts <commit> [--yes]
// It runs every command on the host over ssh, prints each before it runs it, and stops at the first that fails (or
// that runs longer than 10 minutes). Until it changes the pin, a stop leaves the host as it was (but for the backup);
// from then on it prints how to go back, and never goes back by itself: the override alone until the restart, and
// from the restart on, if the new image migrates the database, the database at the restart too. In order:
//   1. the override's pin: exactly one image: line names the image, pinned to a commit (sha-<7 hex digits>), not this
//      one already;
//   2. the image sha-<commit>, pulled (so it is there: CI's Image workflow pushes one for each commit on dev);
//   3. a backup of the database by the server running now (server/cli.ts backup), into /data;
//   4. the new image's migrations on a copy of that backup (server/cli.ts migrate-dry-run, in a container of the new
//      image without a network, nor a database of its own to reach): it stops if a table loses rows or the migrations
//      make problems SQLite's checks find. An image without the command (older than this script) is refused: deploy
//      one of those by hand;
//   5. a yes before the override is touched, unless --yes;
//   6. the override kept as docker-compose.override.yml.bak-<label>, then its pin changed (written whole, then moved
//      into place) and read back;
//   7. docker compose pull of the service;
//   8. a backup at the restart (the way back's database, and the rows to compare), then docker compose up -d;
//   9. the new container healthy (Docker's healthcheck), within DEPLOY_HEALTH_TIMEOUT seconds, on the new image;
//  10. /api/health's version, which names the commit (0.3.1-edge+<commit>);
//  11. the rows of the backup at the restart and of the database now, both counted by the new server (server/cli.ts
//      row-counts): no table may have fewer now, but those the server prunes at its start.
// The settings (environment variables; no host is named in the repository):
//   DEPLOY_SSH      the ssh destination: user@host, or a Host of ~/.ssh/config. ssh never asks for a password here
//                   (BatchMode): a key or an agent signs in;
//   DEPLOY_STACK    the folder on the host with docker-compose.yml and docker-compose.override.yml;
//   DEPLOY_DATA     the host's folder the service has at /data (the compose file's ./data, as an absolute path);
//   DEPLOY_SERVICE  the service in the compose file (pumpernickel);
//   DEPLOY_IMAGE    the image, without a tag (ghcr.io/mtunix/pumpernickel);
//   DEPLOY_SUDO     1 (the default): docker through sudo -n, which must not ask for a password; 0: docker as it is;
//   DEPLOY_HEALTH_TIMEOUT  how long to wait for the new container to be healthy, in seconds (300; the compose file's
//                   healthcheck first looks after a minute).
// The label of a run's backups is deploy-<commit>-<its start in UTC>, so a run never overwrites an earlier one's; they
// stay until removed (docs/self-hosting.md, "To update").
import { spawn } from 'node:child_process'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'
import { compareRowCounts, describeChange, type RowCounts } from '../server/platform/row-changes.ts'

/** What a program did: its exit code and output; timedOut: it ran too long, and was stopped. */
export type Ran = { code: number; out: string; err: string; timedOut?: boolean }

/** Runs a program (argv[0]) with its arguments, input on its stdin; what it did. Rejects if it can't be started. */
export type Runner = (argv: string[], input?: string) => Promise<Ran>

/** What the deploy reaches outside: programs, the person (say; ask, when there is a terminal to ask on), the clock. */
export type DeployDeps = {
  run: Runner
  say: (text: string) => void
  ask?: (question: string) => Promise<string>
  sleep: (ms: number) => Promise<void>
  now: () => Date
}

type Env = Record<string, string | undefined>

type Config = { ssh: string; stack: string; data: string; service: string; image: string; docker: string; healthTimeoutS: number }

const usage = [
  'Usage: node scripts/deploy.ts <commit> [--yes]',
  'Deploys the image <DEPLOY_IMAGE>:sha-<commit> (the commit\'s first 7 hex digits) to the host: docs/reference/develop.md, "Develop".',
  '--yes: without asking before the restart.',
  'Settings: DEPLOY_SSH, DEPLOY_STACK, DEPLOY_DATA; DEPLOY_SERVICE (pumpernickel), DEPLOY_IMAGE (ghcr.io/mtunix/pumpernickel),',
  'DEPLOY_SUDO (1: docker through sudo -n; 0), DEPLOY_HEALTH_TIMEOUT (seconds, 300).',
].join('\n')

/**
 * The tables the server prunes when it starts (and every hour after), so the restart alone may leave fewer rows in
 * them: ended sessions, devices and links, sign-ins long past and ended API tokens (pruneSignIns,
 * server/auth/sessions.ts), and idempotency keys older than a week (pruneIdempotencyKeys,
 * server/platform/idempotency.ts). Fewer rows elsewhere fail the deploy's last step.
 */
export const prunedAtStart = ['api_tokens', 'devices', 'idempotency_keys', 'invites', 'known_devices', 'sessions'] as const

/** The file with the pin, in DEPLOY_STACK. */
const overrideFile = 'docker-compose.override.yml'

/** A look at the new container every this many ms. */
const pollMs = 5000

/**
 * How long a command on the host may run, in ms: ssh is stopped after it. The longest are a pull of the image and the
 * dry run on a copy of the database (seconds to a minute or two on a small host); one that hangs (a lock, a pull that
 * never ends) must not hold the deploy for ever.
 */
const commandTimeoutMs = 10 * 60_000

/** The settings from env, or what is wrong with them. */
function deployConfig(env: Env): Config | { problem: string } {
  const value = (name: string) => env[name] || undefined
  const ssh = value('DEPLOY_SSH')
  if (!ssh) return { problem: 'DEPLOY_SSH is not set: the ssh destination of the host (user@host, or a Host of ~/.ssh/config).' }
  if (ssh.startsWith('-')) return { problem: 'DEPLOY_SSH must not start with "-".' }
  const stack = value('DEPLOY_STACK')
  if (!stack) return { problem: 'DEPLOY_STACK is not set: the folder on the host with docker-compose.yml and its override (an absolute path).' }
  if (!stack.startsWith('/')) return { problem: 'DEPLOY_STACK must be an absolute path.' }
  const data = value('DEPLOY_DATA')
  if (!data) return { problem: "DEPLOY_DATA is not set: the host's folder the service has at /data (an absolute path)." }
  // (A name that isn't a path would be a volume of Docker's, made empty, for the dry run.)
  if (!data.startsWith('/')) return { problem: 'DEPLOY_DATA must be an absolute path.' }
  // (/ would be mounted at /data, and the way back would write /training.db.)
  if (!data.replace(/\/+$/, '')) return { problem: 'DEPLOY_DATA must be a folder below /, not / itself.' }
  const service = value('DEPLOY_SERVICE') ?? 'pumpernickel'
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(service)) return { problem: 'DEPLOY_SERVICE must be a service name of the compose file.' }
  const image = value('DEPLOY_IMAGE') ?? 'ghcr.io/mtunix/pumpernickel'
  // A registry may have a port (host:5000/name), so only the name's last part must have no ":" (a tag).
  if (!/^[a-z0-9][a-z0-9._:/-]*$/.test(image) || image.split('/').at(-1)!.includes(':'))
    return { problem: 'DEPLOY_IMAGE must be an image name without a tag or digest.' }
  const sudo = value('DEPLOY_SUDO') ?? '1'
  if (sudo !== '1' && sudo !== '0') return { problem: 'DEPLOY_SUDO must be 1 (docker through sudo -n, the default) or 0.' }
  const timeout = value('DEPLOY_HEALTH_TIMEOUT') ?? '300'
  if (!/^\d+$/.test(timeout) || Number(timeout) < 1) return { problem: 'DEPLOY_HEALTH_TIMEOUT must be a whole number of seconds, at least 1.' }
  return { ssh, stack, data, service, image, docker: sudo === '1' ? 'sudo -n docker' : 'docker', healthTimeoutS: Number(timeout) }
}

/** A word as a POSIX shell reads it: as it is when that is safe, else in single quotes. */
export function shellQuote(word: string) {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`
}

/** A command line of words, each quoted for the shell. */
const line = (...words: string[]) => words.map(shellQuote).join(' ')

/**
 * The ssh command that runs command (a shell command line) on destination, in the folder stack. BatchMode: never a
 * prompt for a password or a host key (it fails instead); the others give up on a host that doesn't answer.
 */
export function sshArgv(destination: string, stack: string, command: string) {
  const options = ['BatchMode=yes', 'ConnectTimeout=15', 'ServerAliveInterval=15', 'ServerAliveCountMax=4'].flatMap((option) => ['-o', option])
  return ['ssh', ...options, '--', destination, `cd ${shellQuote(stack)} && ${command}`]
}

/**
 * The pin of the override: the line (from 0) of its one image: line naming the image, the commit it pins, and whether
 * a comment follows it (the deploy keeps it, and it may tell of the old pin).
 */
type Pin = { line: number; sha: string; comment: boolean }

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The pin of the override's content for image: its one image: line naming the image (any service's; a line commented
 * out doesn't count), which must be exactly `image: <image>:sha-<7 hex digits>`, a comment after it allowed. Or what
 * is wrong: none, several, or a pin of something else (a tag, a digest, quotes, anything after it).
 */
export function findPin(content: string, image: string): Pin | { problem: string } {
  const lines = content.split('\n')
  const named = lines.flatMap((text, line) => {
    const found = /^\s*image:[ \t]*(.*?)([ \t]+#.*)?[ \t]*\r?$/.exec(text)
    const value = found?.[1]
    if (value === undefined || !(value === image || value.startsWith(`${image}:`) || value.startsWith(`${image}@`))) return []
    return [{ line, value, comment: found![2] !== undefined }]
  })
  if (named.length === 0) return { problem: `${overrideFile} has no image: line for ${image}: pin one, e.g. "image: ${image}:sha-<commit>".` }
  if (named.length > 1)
    return {
      problem: `${overrideFile} has ${named.length} image: lines for ${image} (lines ${named.map(({ line }) => line + 1).join(', ')}): the deploy changes exactly one.`,
    }
  const [{ line, value, comment }] = named
  const sha = new RegExp(`^${escaped(image)}:sha-([0-9a-f]{7})$`).exec(value)?.[1]
  if (!sha)
    return {
      problem: `${overrideFile} pins ${value} on line ${line + 1}, not a commit: the deploy changes only "image: ${image}:sha-<7 hex digits>" (a comment after it may stay).`,
    }
  return { line, sha, comment }
}

/** The override's content with its pin changed to sha, and nothing else. */
export function withPin(content: string, pin: Pick<Pin, 'line' | 'sha'>, sha: string) {
  const lines = content.split('\n')
  lines[pin.line] = lines[pin.line].replace(`:sha-${pin.sha}`, `:sha-${sha}`) // the tag comes before any comment
  return lines.join('\n')
}

/**
 * Runs programs for real: output gathered, the input (if any) on stdin, else no stdin at all. One still running after
 * timeoutMs is stopped (SIGTERM; for ssh, what runs on the host may go on): timedOut, exit code 1, the output so far.
 */
export function spawnRunner({ timeoutMs = commandTimeoutMs }: { timeoutMs?: number } = {}): Runner {
  return (argv, input) =>
    new Promise((resolve, reject) => {
      const child = spawn(argv[0], argv.slice(1), { stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] })
      let out = ''
      let err = ''
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        child.kill()
        // What it started may hold its output open: closed here, so it is done once it exited.
        child.stdout!.destroy()
        child.stderr!.destroy()
      }, timeoutMs)
      child.stdout!.setEncoding('utf8').on('data', (chunk: string) => (out += chunk))
      child.stderr!.setEncoding('utf8').on('data', (chunk: string) => (err += chunk))
      child.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      child.stdin?.on('error', () => {}) // a program that exits before it read all: its exit code says what happened
      child.on('close', (code) => {
        clearTimeout(timer)
        resolve(timedOut ? { code: 1, out, err, timedOut } : { code: code ?? 1, out, err })
      })
      if (input !== undefined) child.stdin!.end(input)
    })
}

/** Why the deploy stopped: said to whoever runs it (exit code 1). */
class Stop extends Error {}

/** Runs a command on the host (deploy's host()). */
type Host = (command: string, options?: { input?: string; show?: 'all' | 'command' | 'none' }) => Promise<Ran>

/** The output of a command, indented, without its last line break. */
const indented = (text: string) =>
  text
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')

/** Each table's rows from row-counts' JSON, or undefined for anything else. */
function rowCountsIn(text: string): RowCounts | undefined {
  try {
    const counts: unknown = JSON.parse(text)
    if (typeof counts !== 'object' || counts === null || Array.isArray(counts)) return undefined
    return Object.values(counts).every((count) => Number.isInteger(count) && count >= 0) ? (counts as RowCounts) : undefined
  } catch {
    return undefined
  }
}

/** The label of this run's backups: deploy-<commit>-<now in UTC, to the second>. */
const labelOf = (sha: string, now: Date) =>
  `deploy-${sha}-${now
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')
    .replace(/[-:]/g, '')}`

/** The deploy: args are the command line's (after the script), env its settings. Returns the exit code. */
export async function deploy(args: string[], env: Env, deps: DeployDeps): Promise<number> {
  const { say } = deps
  const yes = args.includes('--yes')
  const rest = args.filter((arg) => arg !== '--yes')
  if (rest.length !== 1 || rest[0].startsWith('-')) {
    say(usage)
    return 2
  }
  const commit = rest[0].toLowerCase()
  if (!/^[0-9a-f]{7,40}$/.test(commit)) {
    say(`The commit must be 7 to 40 hex digits, e.g. abc1234.\n${usage}`)
    return 2
  }
  const config = deployConfig(env)
  if ('problem' in config) {
    say(`${config.problem}\n${usage}`)
    return 2
  }
  if (!yes && !deps.ask) {
    say('Not a terminal to ask on: pass --yes to deploy without asking.')
    return 2
  }

  const { ssh, stack, data, service, docker } = config
  const sha = commit.slice(0, 7) // the image's tag: sha-<7 hex digits> (.github/workflows/image.yml)
  const image = `${config.image}:sha-${sha}`
  const label = labelOf(sha, deps.now())
  const backup = `/data/training.db.bak-${label}` // in the container; on the host in DEPLOY_DATA
  const restartBackup = `${backup}-restart` // the database at the restart: the way back's, and the rows compared
  const dataFolder = data.replace(/\/+$/, '')
  const hostBackup = `${dataFolder}/training.db.bak-${label}`
  const hostRestartBackup = `${hostBackup}-restart`
  const keptOverride = `${overrideFile}.bak-${label}`
  const newOverride = `${overrideFile}.new-${label}`
  // A container of the new image: no network; a database path that leads nowhere (and no DATABASE_URL), so nothing in
  // it can open the live database by default, only the file it is given; its /tmp in memory (the dry run's copy),
  // capped at 512 MB: the copy is the size of the database, a few MB, so the cap is only against a runaway.
  const inNewImage = (...words: string[]) =>
    `${docker} ${line('run', '--rm', '--network', 'none', '-e', 'DB_PATH=/nonexistent/training.db', '-e', 'DATABASE_URL=', '--tmpfs', '/tmp:size=512m', '-v', `${data}:/data`, image, ...words)}`
  const compose = (...words: string[]) => `${docker} compose ${line(...words)}`
  const sudo = docker === 'sudo -n docker' ? 'sudo -n ' : '' // the data folder is as much docker's as docker is

  /**
   * Runs command on the host, after printing it and then its output (show: all), only the command (its output is
   * read, not shown: the override may hold secrets) or neither (a look done again); stderr always. What it did.
   */
  const host: Host = async (command, { input, show = 'all' } = {}) => {
    if (show !== 'none') say(`$ ${command}`)
    let ran: Ran
    try {
      ran = await deps.run(sshArgv(ssh, stack, command), input)
    } catch (error) {
      throw new Stop(`ssh could not be run: ${(error as Error).message}`)
    }
    if (ran.timedOut)
      throw new Stop(`the command did not finish within ${commandTimeoutMs / 1000} s, and ssh was stopped: on the host it may still be running.`)
    if (show === 'all' && ran.out.trim()) say(indented(ran.out))
    if (ran.err.trim()) say(indented(ran.err))
    return ran
  }
  /** Runs command on the host as host does; stops with why (and what to know, if anything) when it fails. */
  const must = async (command: string, why: string, options: Parameters<Host>[1] & { hint?: string } = {}) => {
    const ran = await host(command, options)
    if (ran.code !== 0) throw new Stop(`${why} (exit code ${ran.code})${options.hint ? `: ${options.hint}` : ''}.`)
    return ran
  }

  let step = 0
  const title = (text: string) => say(`\n[${++step}/11] ${text}`)
  let backedUp = false
  let pinChanging = false
  let restarted = false // up -d was run (it may have failed): the new image may have started on the database
  let migrates = true // the dry run applied migrations (or its report doesn't say it had none): the safe guess
  let oldSha = ''
  const rollback = () => line('ssh', ssh, `cd ${shellQuote(stack)} && cp -p ${keptOverride} ${overrideFile} && ${compose('up', '-d', service)}`)
  // The way back once migrations may have run: the database at the restart put back (its -wal and -shm removed: they
  // are the migrated database's), then the override, then a restart.
  const fullReturn = () =>
    line(
      'ssh',
      ssh,
      `cd ${shellQuote(stack)} && ${compose('stop', service)} && ${sudo}${line('cp', '-p', hostRestartBackup, `${dataFolder}/training.db`)} && ${sudo}${line('rm', '-f', `${dataFolder}/training.db-wal`, `${dataFolder}/training.db-shm`)} && cp -p ${keptOverride} ${overrideFile} && ${compose('up', '-d', service)}`,
    )
  const noMigration = `sha-${sha} ran no migration (the dry run had none to apply), so the database stays as it is.`
  /** How to go back, once the pin changed: which way applies, and the command. */
  const wayBack = (done: 'ran' | 'stopped') => {
    if (!restarted)
      return [
        `Nothing was rolled back. To go back to sha-${oldSha} (the override as it was): the service was not restarted, so it runs sha-${oldSha} on its database as it was.`,
        `  ${rollback()}`,
      ]
    const nothing = done === 'stopped' ? 'Nothing was rolled back. ' : ''
    if (!migrates)
      return [
        `${nothing}To go back to sha-${oldSha} (the override as it was, and a restart): ${noMigration}`,
        `  ${rollback()}`,
        ...(done === 'stopped' ? [`The database at the restart: ${hostRestartBackup}.`] : []),
      ]
    return [
      `${nothing}sha-${sha} ${done === 'ran' ? 'migrated' : 'may have migrated'} the database when it started (the dry run applied migrations to its copy), and sha-${oldSha} may not work with it.`,
      // Run a day later, or twice, the way back would throw away what was written since the backup.
      ...(done === 'ran'
        ? [
            'Only right after this deploy, before anything is written: restoring the backup later loses everything written since it was taken. Later, fix forward instead.',
          ]
        : []),
      `To go back to sha-${oldSha}, the database goes back to the backup at the restart too (what was written since then is lost): the service stopped, the backup in place of training.db (its -wal and -shm removed), the override as it was, and a restart:`,
      `  ${fullReturn()}`,
    ]
  }

  say(`Deploying ${image} on ${ssh}, in ${stack} (the service ${service}, its data in ${data}).`)
  try {
    title(`The pin in ${overrideFile}`)
    const read = async () => (await must(`cat ${overrideFile}`, `${overrideFile} could not be read`, { show: 'command' })).out
    const content = await read()
    const pin = findPin(content, config.image)
    if ('problem' in pin) throw new Stop(pin.problem)
    oldSha = pin.sha
    if (pin.sha === sha) throw new Stop(`${overrideFile} pins sha-${sha} already: nothing to deploy.`)
    say(`The override pins sha-${pin.sha} (line ${pin.line + 1}); the deploy pins sha-${sha}.`)

    title(`The image ${image}`)
    await must(`${docker} ${line('pull', '-q', image)}`, `the image ${image} could not be pulled`, {
      hint: "CI's Image workflow pushes it once CI passed on the commit, on dev",
    })

    title('A backup of the database')
    await must(compose('exec', '-T', service, 'node', 'server/cli.ts', 'backup', backup), 'the backup failed')
    backedUp = true

    title("The new version's migrations on a copy of the backup")
    const dryRun = await host(inNewImage('node', 'server/cli.ts', 'migrate-dry-run', backup))
    if (dryRun.code === 2)
      throw new Stop(`the image sha-${sha} has no migrate-dry-run (it is older than this script): this script deploys only images that have it.`)
    if (dryRun.code !== 0) throw new Stop(`the dry run of the migrations failed (exit code ${dryRun.code}): its report is above.`)
    // Only its own words say there was nothing to apply (server/platform/dry-run.ts); anything else: migrations.
    migrates = !dryRun.out.split('\n').includes('- no migration to apply: the file is up to date')

    title('Go on?')
    if (yes) say('--yes: without asking.')
    else {
      const answer = await deps.ask!(`Restart ${service} on sha-${sha} (it runs sha-${oldSha} now)? [y/N] `)
      if (!/^(y|yes)$/i.test(answer.trim())) throw new Stop('not confirmed.')
    }

    title(`The pin: sha-${sha}`)
    if ((await read()) !== content) throw new Stop(`${overrideFile} changed while the deploy ran: run it again.`)
    await must(`test ! -e ${keptOverride} && cp -p ${overrideFile} ${keptOverride}`, `the override could not be kept as ${keptOverride}`)
    pinChanging = true
    say(`From here on, if the deploy stops (or is stopped), this goes back to sha-${oldSha}:\n  ${rollback()}`)
    const pinned = withPin(content, pin, sha)
    // Written whole next to it, then moved into place: a broken connection leaves the override as it was.
    await must(`cp -p ${overrideFile} ${newOverride} && cat > ${newOverride} && mv ${newOverride} ${overrideFile}`, 'the new override could not be written', {
      input: pinned,
    })
    if ((await read()) !== pinned) throw new Stop(`${overrideFile} does not read back as written.`)
    if (pin.comment) say(`The comment after the pin on line ${pin.line + 1} is kept as it was: it may need updating.`)

    title(`The image for ${service}`)
    await must(compose('pull', '-q', service), 'docker compose pull failed')

    title(`The restart on sha-${sha}`)
    // Just before the restart: what the old version wrote until now is in it.
    await must(compose('exec', '-T', service, 'node', 'server/cli.ts', 'backup', restartBackup), 'the backup at the restart failed')
    if (migrates)
      say(
        `From here on, sha-${sha} migrates the database when it starts (the dry run applied migrations to its copy), and sha-${oldSha} may not work with it: if the deploy stops (or is stopped), this goes back to sha-${oldSha}, the database too (what is written from now on is lost):\n  ${fullReturn()}`,
      )
    else say(`sha-${sha} has no migration to run (the dry run had none to apply): the way back above stays as it is.`)
    restarted = true
    await must(compose('up', '-d', service), 'docker compose up -d failed')

    title(`Waiting until ${service} is healthy`)
    await waitForHealthy(config, image, host, deps)

    title('The version it reports')
    const script =
      'fetch("http://127.0.0.1:" + (process.env.PORT || 3000) + "/api/health", { signal: AbortSignal.timeout(10000) }).then((r) => r.text()).then((t) => console.log(t))'
    const answer = await must(compose('exec', '-T', service, 'node', '-e', script), '/api/health did not answer')
    let body: { ok?: unknown; version?: unknown } | undefined
    try {
      body = JSON.parse(answer.out)
    } catch {
      throw new Stop(`/api/health answered what is no JSON: ${answer.out.trim()}`)
    }
    const version = body?.version
    if (body?.ok !== true || typeof version !== 'string' || !version.endsWith(`+${sha}`))
      throw new Stop(`the server reports the version ${String(version)}, not one of sha-${sha}.`)

    title('The rows at the restart and now')
    // Both counted by the new server (the old one may have no row-counts): the backup is a file of its own.
    const atRestart = await host(compose('exec', '-T', service, 'node', 'server/cli.ts', 'row-counts', restartBackup), { show: 'command' })
    const before = atRestart.code === 0 ? rowCountsIn(atRestart.out) : undefined
    if (!before) throw new Stop(`the rows of the backup at the restart could not be counted (exit code ${atRestart.code}).`)
    const now = await host(compose('exec', '-T', service, 'node', 'server/cli.ts', 'row-counts'), { show: 'command' })
    const after = now.code === 0 ? rowCountsIn(now.out) : undefined
    if (!after) throw new Stop(`the rows could not be counted (exit code ${now.code}).`)
    const { changed, lost } = compareRowCounts(before, after)
    const pruned = (table: string) => (prunedAtStart as readonly string[]).includes(table)
    say(changed.length ? 'Rows, at the restart → now:' : 'Rows, at the restart → now: no table changed')
    for (const change of changed)
      say(`- ${describeChange(change)}${lost.includes(change) && pruned(change.table) ? ': the server removes what has ended of these when it starts' : ''}`)
    const fewer = lost.filter((change) => !pruned(change.table)).map((change) => change.table)
    if (fewer.length)
      throw new Stop(
        `fewer rows than at the restart in ${fewer.join(', ')}: if nobody deleted any meanwhile, the new version lost them. Or the server, as it started, removed accounts deleted 30 days ago, with all their data${fewer.includes('users') ? ' (users has fewer rows too)' : ''}: it did if ${compose('logs', service)} | grep 'deleted account' finds "Removed … deleted account".`,
      )

    say(`\nDeployed sha-${sha}: healthy, version ${version}, no table has fewer rows than at the restart.`)
    say(
      `The database at the restart: ${hostRestartBackup}; the one of the dry run: ${hostBackup}; the override before the deploy: ${stack.replace(/\/+$/, '')}/${keptOverride}.`,
    )
    say('They stay in their folders until removed (docs/self-hosting.md, "To update").')
    for (const text of wayBack('ran')) say(text)
    return 0
  } catch (error) {
    // Anything else too (a bug): the person still learns where the host is, and how to go back.
    say(`\nStopped: ${error instanceof Stop ? error.message : `the deploy failed: ${(error as Error).message}`}`)
    if (!pinChanging) say(backedUp ? `The host is as it was, but for the backup ${hostBackup}.` : 'The host is as it was.')
    else for (const text of wayBack('stopped')) say(text)
    return 1
  }
}

/**
 * Waits until the service's container is healthy (Docker's healthcheck), looking every pollMs, for the timeout; it
 * must run the image, and not have stopped or restarted. Stops otherwise.
 */
async function waitForHealthy(config: Config, image: string, host: Host, deps: DeployDeps) {
  const { docker, service, healthTimeoutS } = config
  // -a: a container that exited is listed too, and stops the wait at once.
  const ps = `${docker} compose ${line('ps', '-a', '-q', service)}`
  const format = '{"image":{{json .Config.Image}},"restarts":{{.RestartCount}},"state":{{json .State}}}'
  const start = deps.now().getTime()
  const waited = () => deps.now().getTime() - start
  deps.say(`(A look every ${pollMs / 1000} s, for up to ${healthTimeoutS} s.)`)
  let id = ''
  let shown = '' // the state said last
  // Each command printed the first time only: the looks after it are the same.
  let psShown = false
  let inspectShown = false
  for (;;) {
    if (!id) {
      const listed = await host(ps, { show: psShown ? 'none' : 'all' })
      psShown = true
      if (listed.code !== 0) throw new Stop(`docker compose ps failed (exit code ${listed.code}).`)
      const ids = listed.out.split('\n').filter((id) => id.trim())
      if (ids.length > 1) throw new Stop(`docker compose ps lists ${ids.length} containers of ${service}: one was expected.`)
      id = ids[0]?.trim() ?? ''
    }
    let health = 'no container yet'
    if (id) {
      const inspect = `${docker} ${line('inspect', '--format', format, id)}`
      const looked = await host(inspect, { show: inspectShown ? 'none' : 'command' })
      inspectShown = true
      if (looked.code !== 0) throw new Stop(`docker inspect failed (exit code ${looked.code}).`)
      let container: { image?: string; restarts?: number; state?: { Status?: string; Health?: { Status?: string } } }
      try {
        container = JSON.parse(looked.out)
      } catch {
        throw new Stop(`docker inspect answered what is no JSON: ${looked.out.trim()}`)
      }
      if (container.image !== image) throw new Stop(`${service} runs ${container.image}, not ${image}: is the pin the one the service uses?`)
      const status = container.state?.Status ?? 'unknown'
      const restarts = container.restarts ?? 0
      if (restarts > 0 || ['restarting', 'exited', 'dead', 'removing', 'paused'].includes(status))
        throw new Stop(`${service} stopped (${status}, ${restarts} ${restarts === 1 ? 'restart' : 'restarts'}): docker compose logs ${service} says why.`)
      health = container.state?.Health?.Status ?? ''
      if (!health) throw new Stop(`${service} has no healthcheck to wait for (docker-compose.yml has one).`)
      if (health === 'healthy') {
        deps.say(`  healthy after ${Math.round(waited() / 1000)} s`)
        return
      }
      if (health === 'unhealthy') throw new Stop(`${service} is unhealthy: docker compose logs ${service} says why.`)
    }
    if (health !== shown) deps.say(`  ${health} (${Math.round(waited() / 1000)} s)`)
    shown = health
    if (waited() >= healthTimeoutS * 1000)
      throw new Stop(`${service} was not healthy within ${healthTimeoutS} s (${health}): docker compose logs ${service} says why.`)
    await deps.sleep(pollMs)
  }
}

// Run as a script (not when a test imports it).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const ask = stdin.isTTY
    ? async (question: string) => {
        const terminal = createInterface({ input: stdin, output: stdout })
        try {
          return await terminal.question(question)
        } finally {
          terminal.close()
        }
      }
    : undefined
  const deps: DeployDeps = {
    run: spawnRunner(),
    say: (text) => console.log(text),
    ask,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => new Date(),
  }
  process.exitCode = await deploy(process.argv.slice(2), process.env, deps)
}
