// The deploy script (scripts/deploy.ts; docs/reference/develop.md, "Develop"), against a fake host: every command it
// would run over ssh, in order, and where it stops. No test reaches a real host.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deploy, findPin, prunedAtStart, shellQuote, spawnRunner, sshArgv, withPin, type DeployDeps, type Ran } from './deploy.ts'
import { openSqlite } from '../server/platform/orm.ts'
import { countRows } from '../server/platform/row-counts.ts'

const env = { DEPLOY_SSH: 'deploy@pi.example', DEPLOY_STACK: '/srv/stack', DEPLOY_DATA: '/srv/data' }
const label = 'deploy-abc1234-20261223T150405Z'
const backup = `/data/training.db.bak-${label}`
const restartBackup = `${backup}-restart`
const image = 'ghcr.io/mtunix/pumpernickel:sha-abc1234'
/** A container of the new image: no network, a database path that is none, its /tmp in memory, and the data folder. */
const inNewImage = `sudo -n docker run --rm --network none -e DB_PATH=/nonexistent/training.db -e DATABASE_URL= --tmpfs /tmp:size=512m -v /srv/data:/data ${image}`
const inspect = `sudo -n docker inspect --format '{"image":{{json .Config.Image}},"restarts":{{.RestartCount}},"state":{{json .State}}}' c0ffee`
const health = `sudo -n docker compose exec -T pumpernickel node -e 'fetch("http://127.0.0.1:" + (process.env.PORT || 3000) + "/api/health", { signal: AbortSignal.timeout(10000) }).then((r) => r.text()).then((t) => console.log(t))'`
const rollback = `ssh deploy@pi.example 'cd /srv/stack && cp -p docker-compose.override.yml.bak-${label} docker-compose.override.yml && sudo -n docker compose up -d pumpernickel'`
/** The way back after migrations: the service stopped, the database at the restart put back, the override, a restart. */
const fullReturn = `ssh deploy@pi.example 'cd /srv/stack && sudo -n docker compose stop pumpernickel && sudo -n cp -p /srv/data/training.db.bak-${label}-restart /srv/data/training.db && sudo -n rm -f /srv/data/training.db-wal /srv/data/training.db-shm && cp -p docker-compose.override.yml.bak-${label} docker-compose.override.yml && sudo -n docker compose up -d pumpernickel'`

const override = (sha: string) =>
  [
    'services:',
    '  pumpernickel:',
    `    image: ghcr.io/mtunix/pumpernickel:sha-${sha} # pinned by hand`,
    '    environment:',
    '      - PUBLIC_URL=https://pumpernickel.example.org',
    '',
  ].join('\n')

const counts = { plans: 2, sessions: 4, set_logs: 120, weights: 30 }
const dryRunReport = [
  `A dry run of the migrations on a copy of ${backup} (the file itself is left as it is):`,
  '- no migration to apply: the file is up to date',
  'Rows, before → after: no table changed',
  'integrity_check: ok',
  'foreign_key_check: ok',
  'No table lost rows, and both checks pass.',
].join('\n')
/** The dry run's report when the new image has a migration the database lacks. */
const migratingReport = [
  `A dry run of the migrations on a copy of ${backup} (the file itself is left as it is):`,
  '- applied migration Migration20261223090315_holidays',
  'Rows, before → after:',
  '- kept_apart: a new table, 0 rows',
  '- mikro_orm_migrations: 21 → 22',
  'integrity_check: ok',
  'foreign_key_check: ok',
  'No table lost rows, and both checks pass.',
].join('\n')
const container = (healthStatus: string, more: { status?: string; restarts?: number; image?: string } = {}) =>
  JSON.stringify({
    image: more.image ?? image,
    restarts: more.restarts ?? 0,
    state: { Status: more.status ?? 'running', Running: true, Health: { Status: healthStatus } },
  })

type Step =
  | 'read'
  | 'pull'
  | 'backup'
  | 'dry-run'
  | 'keep-override'
  | 'write'
  | 'compose-pull'
  | 'restart-backup'
  | 'up'
  | 'ps'
  | 'inspect'
  | 'health'
  | 'counts-restart'
  | 'counts-after'

/** The docker command, the service and the image of a host (the defaults, and sudo -n). */
type Setup = { docker: string; service: string; image: string }
const defaults: Setup = { docker: 'sudo -n docker', service: 'pumpernickel', image }

/** Which step a command on the host is, from the command itself. */
function stepOf(command: string, { docker, service, image }: Setup = defaults): Step {
  if (command === 'cat docker-compose.override.yml') return 'read'
  if (command === `${docker} pull -q ${image}`) return 'pull'
  if (command.startsWith(`${docker} compose exec -T ${service} node server/cli.ts backup `)) return command.endsWith('-restart') ? 'restart-backup' : 'backup'
  if (command.startsWith(`${inNewImage.replace('sudo -n docker', docker).replace(defaults.image, image)} node server/cli.ts migrate-dry-run `)) return 'dry-run'
  if (command.startsWith('test ! -e ')) return 'keep-override'
  if (command.includes('cat > ')) return 'write'
  if (command === `${docker} compose pull -q ${service}`) return 'compose-pull'
  if (command === `${docker} compose up -d ${service}`) return 'up'
  if (command === `${docker} compose ps -a -q ${service}`) return 'ps'
  if (command === inspect.replace('sudo -n docker', docker)) return 'inspect'
  if (command === health.replace('sudo -n docker', docker).replace(' pumpernickel ', ` ${service} `)) return 'health'
  if (command.startsWith(`${docker} compose exec -T ${service} node server/cli.ts row-counts /data/`)) return 'counts-restart'
  if (command === `${docker} compose exec -T ${service} node server/cli.ts row-counts`) return 'counts-after'
  throw new Error(`a command the fake host doesn't know: ${command}`)
}

/**
 * A host as the deploy finds it: the override pins sha-0d1e2f3, everything works, the new container is starting at
 * the first look and healthy at the second. answers changes what a step answers (each time, or one after another).
 */
class FakeHost {
  commands: string[] = []
  override = override('0d1e2f3')
  answers: Partial<Record<Step, Partial<Ran> | Partial<Ran>[]>> = {}
  containers = [container('starting'), container('healthy')]
  dryRun = dryRunReport
  /** The rows of the backup at the restart, and of the database after it. */
  before: Record<string, number> = { ...counts }
  after: Record<string, number> = { ...counts, kept_apart: 0 }

  setup: Setup

  constructor(setup: Setup = defaults) {
    this.setup = setup
  }

  run = async (argv: string[], input?: string): Promise<Ran> => {
    const prefix = sshArgv('deploy@pi.example', '/srv/stack', '').slice(0, -1)
    expect(argv.slice(0, -1)).toEqual(prefix)
    const remote = argv.at(-1)!
    expect(remote.startsWith('cd /srv/stack && ')).toBe(true)
    const command = remote.slice('cd /srv/stack && '.length)
    this.commands.push(command)
    const step = stepOf(command, this.setup)
    const answer = this.answers[step]
    if (answer) {
      const next = Array.isArray(answer) ? answer.shift() : answer
      if (next) return { code: 0, out: '', err: '', ...next }
    }
    if (step === 'read') return { code: 0, out: this.override, err: '' }
    if (step === 'write') {
      this.override = input!
      return { code: 0, out: '', err: '' }
    }
    if (step === 'backup') return { code: 0, out: `Backed up /data/training.db to ${backup}.\n`, err: '' }
    if (step === 'restart-backup') return { code: 0, out: `Backed up /data/training.db to ${restartBackup}.\n`, err: '' }
    if (step === 'dry-run') return { code: 0, out: `${this.dryRun}\n`, err: '' }
    if (step === 'counts-restart') return { code: 0, out: JSON.stringify(this.before, null, 2), err: '' }
    if (step === 'ps') return { code: 0, out: 'c0ffee\n', err: '' }
    if (step === 'inspect') return { code: 0, out: `${this.containers.length > 1 ? this.containers.shift() : this.containers[0]}\n`, err: '' }
    if (step === 'health') return { code: 0, out: '{"ok":true,"version":"0.3.2-edge+abc1234"}\n', err: '' }
    if (step === 'counts-after') return { code: 0, out: JSON.stringify(this.after, null, 2), err: '' }
    return { code: 0, out: '', err: '' }
  }
}

/** The steps of the commands host ran, in order (with the default setup). */
const steps = (host: FakeHost) => host.commands.map((command) => stepOf(command))

/** The deploy against host, at 2026-12-23 15:04:05 UTC on a clock that sleeping moves on. */
function deps(host: FakeHost, more: Partial<DeployDeps> = {}) {
  let now = Date.parse('2026-12-23T15:04:05Z')
  const said: string[] = []
  const deps: DeployDeps = {
    run: host.run,
    say: (text) => said.push(...text.split('\n')),
    sleep: async (ms) => {
      now += ms
    },
    now: () => new Date(now),
    ...more,
  }
  return { deps, said }
}

test('the deploy, step by step: the pin checked, the image pulled, a backup and the dry run on it in the new image, the pin changed (its backup first), a backup at the restart, healthy, the version, and the rows against that backup', async () => {
  const host = new FakeHost()
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(0)
  expect(host.commands).toEqual([
    'cat docker-compose.override.yml',
    `sudo -n docker pull -q ${image}`,
    `sudo -n docker compose exec -T pumpernickel node server/cli.ts backup ${backup}`,
    `${inNewImage} node server/cli.ts migrate-dry-run ${backup}`,
    'cat docker-compose.override.yml',
    `test ! -e docker-compose.override.yml.bak-${label} && cp -p docker-compose.override.yml docker-compose.override.yml.bak-${label}`,
    `cp -p docker-compose.override.yml docker-compose.override.yml.new-${label} && cat > docker-compose.override.yml.new-${label} && mv docker-compose.override.yml.new-${label} docker-compose.override.yml`,
    'cat docker-compose.override.yml',
    'sudo -n docker compose pull -q pumpernickel',
    `sudo -n docker compose exec -T pumpernickel node server/cli.ts backup ${restartBackup}`,
    'sudo -n docker compose up -d pumpernickel',
    'sudo -n docker compose ps -a -q pumpernickel',
    inspect,
    inspect,
    health,
    `sudo -n docker compose exec -T pumpernickel node server/cli.ts row-counts ${restartBackup}`,
    'sudo -n docker compose exec -T pumpernickel node server/cli.ts row-counts',
  ])
  // Only the pinned tag changed, its comment kept (and said to be).
  expect(host.override).toBe(override('abc1234'))
  expect(said).toContain('The comment after the pin on line 3 is kept as it was: it may need updating.')
  // What it did, as it went; the override's content (it may hold secrets) is never shown.
  expect(said).toContain(`$ sudo -n docker compose exec -T pumpernickel node server/cli.ts backup ${backup}`)
  expect(said).toContain('  No table lost rows, and both checks pass.')
  expect(said).toContain('The override pins sha-0d1e2f3 (line 3); the deploy pins sha-abc1234.')
  expect(said).toContain('- kept_apart: a new table, 0 rows')
  expect(said.join('\n')).not.toContain('# pinned by hand')
  // How to go back, as soon as the pin is about to change: on the screen also if the deploy is stopped (Ctrl+C).
  const from = said.indexOf('From here on, if the deploy stops (or is stopped), this goes back to sha-0d1e2f3:')
  expect(said[from + 1]).toBe(`  ${rollback}`)
  expect(from).toBeLessThan(
    said.indexOf(
      `$ cp -p docker-compose.override.yml docker-compose.override.yml.new-${label} && cat > docker-compose.override.yml.new-${label} && mv docker-compose.override.yml.new-${label} docker-compose.override.yml`,
    ),
  )
  expect(from).toBeGreaterThan(
    said.indexOf(`$ test ! -e docker-compose.override.yml.bak-${label} && cp -p docker-compose.override.yml docker-compose.override.yml.bak-${label}`),
  )
  // No migration to run: that way back stays right after the restart too.
  expect(said.indexOf('sha-abc1234 has no migration to run (the dry run had none to apply): the way back above stays as it is.')).toBeLessThan(
    said.indexOf('$ sudo -n docker compose up -d pumpernickel'),
  )
  expect(said.join('\n')).not.toContain(fullReturn)
  expect(said.join('\n')).not.toContain('PUBLIC_URL')
  expect(said.slice(-5)).toEqual([
    'Deployed sha-abc1234: healthy, version 0.3.2-edge+abc1234, no table has fewer rows than at the restart.',
    `The database at the restart: /srv/data/training.db.bak-${label}-restart; the one of the dry run: /srv/data/training.db.bak-${label}; the override before the deploy: /srv/stack/docker-compose.override.yml.bak-${label}.`,
    'They stay in their folders until removed (docs/self-hosting.md, "To update").',
    'To go back to sha-0d1e2f3 (the override as it was, and a restart): sha-abc1234 ran no migration (the dry run had none to apply), so the database stays as it is.',
    `  ${rollback}`,
  ])
})

test('a deploy with migrations: said before the restart, and the way back puts the database at the restart back too, writes since then lost', async () => {
  const host = new FakeHost()
  host.dryRun = migratingReport
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(0)
  // Until the restart the database is as it was: the override alone goes back; from it on, the database too.
  expect(said[said.indexOf('From here on, if the deploy stops (or is stopped), this goes back to sha-0d1e2f3:') + 1]).toBe(`  ${rollback}`)
  const migrating = said.indexOf(
    'From here on, sha-abc1234 migrates the database when it starts (the dry run applied migrations to its copy), and sha-0d1e2f3 may not work with it: if the deploy stops (or is stopped), this goes back to sha-0d1e2f3, the database too (what is written from now on is lost):',
  )
  expect(said[migrating + 1]).toBe(`  ${fullReturn}`)
  expect(migrating).toBeGreaterThan(said.indexOf(`$ sudo -n docker compose exec -T pumpernickel node server/cli.ts backup ${restartBackup}`))
  expect(migrating).toBeLessThan(said.indexOf('$ sudo -n docker compose up -d pumpernickel'))
  expect(said.slice(-5)).toEqual([
    'They stay in their folders until removed (docs/self-hosting.md, "To update").',
    'sha-abc1234 migrated the database when it started (the dry run applied migrations to its copy), and sha-0d1e2f3 may not work with it.',
    'Only right after this deploy, before anything is written: restoring the backup later loses everything written since it was taken. Later, fix forward instead.',
    'To go back to sha-0d1e2f3, the database goes back to the backup at the restart too (what was written since then is lost): the service stopped, the backup in place of training.db (its -wal and -shm removed), the override as it was, and a restart:',
    `  ${fullReturn}`,
  ])
  // Printed, never run.
  expect(host.commands.some((command) => command.includes('compose stop'))).toBe(false)
})

test('a dry run whose report says neither (an image that reports otherwise): taken as migrations, the safe way back', async () => {
  const host = new FakeHost()
  host.dryRun = 'Something else.'
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(0)
  expect(said.at(-1)).toBe(`  ${fullReturn}`)
})

test('docker without sudo (DEPLOY_SUDO=0), another service and image, and the full commit', async () => {
  const own = 'registry.example/me/app'
  const host = new FakeHost({ docker: 'docker', service: 'app', image: `${own}:sha-abc1234` })
  host.override = override('0d1e2f3').replace('ghcr.io/mtunix/pumpernickel', own)
  host.containers = [container('healthy', { image: `${own}:sha-abc1234` })]
  const { deps: d, said } = deps(host)

  const settings = { ...env, DEPLOY_SUDO: '0', DEPLOY_SERVICE: 'app', DEPLOY_IMAGE: own }
  expect(await deploy(['ABC1234def5678abc1234def5678abc1234def56', '--yes'], settings, d)).toBe(0)
  expect(said).toContain(`$ docker pull -q ${own}:sha-abc1234`)
  expect(said).toContain('$ docker compose up -d app')
  expect(host.override).toBe(override('abc1234').replace('ghcr.io/mtunix/pumpernickel', own))
  expect(said.at(-1)).toBe(
    `  ssh deploy@pi.example 'cd /srv/stack && cp -p docker-compose.override.yml.bak-${label} docker-compose.override.yml && docker compose up -d app'`,
  )

  const migrating = new FakeHost({ docker: 'docker', service: 'app', image: `${own}:sha-abc1234` })
  migrating.override = host.override.replace('sha-abc1234', 'sha-0d1e2f3')
  migrating.containers = [container('healthy', { image: `${own}:sha-abc1234` })]
  migrating.dryRun = migratingReport
  const run = deps(migrating)
  expect(await deploy(['abc1234', '--yes'], settings, run.deps)).toBe(0)
  expect(run.said.at(-1)).toBe(
    `  ssh deploy@pi.example 'cd /srv/stack && docker compose stop app && cp -p /srv/data/training.db.bak-${label}-restart /srv/data/training.db && rm -f /srv/data/training.db-wal /srv/data/training.db-shm && cp -p docker-compose.override.yml.bak-${label} docker-compose.override.yml && docker compose up -d app'`,
  )
})

test('a failure before the restart stops there: nothing on the host is changed but the backup, and there is nothing to roll back', async () => {
  const failures: [Step, Partial<Ran>, string][] = [
    ['read', { code: 1, err: 'cat: docker-compose.override.yml: No such file or directory\n' }, 'Stopped: docker-compose.override.yml could not be read'],
    ['pull', { code: 1, err: 'Error response from daemon: manifest unknown\n' }, `Stopped: the image ${image} could not be pulled`],
    ['backup', { code: 1, err: 'service "pumpernickel" is not running\n' }, 'Stopped: the backup failed'],
    ['dry-run', { code: 1, out: 'Failed: rows were lost (plans).\n' }, 'Stopped: the dry run of the migrations failed'],
    ['dry-run', { code: 2, err: 'Usage: node server/cli.ts login-link <username>\n' }, 'Stopped: the image sha-abc1234 has no migrate-dry-run'],
    ['dry-run', { timedOut: true }, 'Stopped: the command did not finish within 600 s'],
    ['keep-override', { code: 1 }, 'Stopped: the override could not be kept'],
  ]
  for (const [step, answer, reason] of failures) {
    const host = new FakeHost()
    host.answers[step] = answer
    const { deps: d, said } = deps(host)

    expect(await deploy(['abc1234', '--yes'], env, d), step).toBe(1)
    expect(
      said.find((line) => line.startsWith('Stopped: ')),
      step,
    ).toMatch(new RegExp(`^${reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
    expect(steps(host), step).not.toContain('write')
    expect(steps(host), step).not.toContain('up')
    expect(host.override, step).toBe(override('0d1e2f3'))
    expect(said.join('\n'), step).not.toContain('To go back')
    expect(said.at(-1), step).toBe(
      ['read', 'pull', 'backup'].includes(step) ? 'The host is as it was.' : `The host is as it was, but for the backup /srv/data/training.db.bak-${label}.`,
    )
  }
})

test('the override changed between the look and the change: stopped, nothing changed', async () => {
  const host = new FakeHost()
  host.answers.read = [{ out: override('0d1e2f3') }, { out: override('0d1e2f3').replace('pinned by hand', 'edited meanwhile') }]
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(1)
  expect(said).toContain('Stopped: docker-compose.override.yml changed while the deploy ran: run it again.')
  expect(steps(host)).not.toContain('keep-override')
})

/** The start of a Stopped: line, as a pattern. */
const failing = (reason: string) => new RegExp(`^${reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)

test('a failure from the change of the pin on, before the restart, stops there: the way back is the override alone, never run', async () => {
  const failures: [string, (host: FakeHost) => void, string][] = [
    ['write', (host) => (host.answers.write = { code: 1, err: 'Permission denied\n' }), 'Stopped: the new override could not be written'],
    [
      'read back',
      (host) => (host.answers.read = [{ out: override('0d1e2f3') }, { out: override('0d1e2f3') }, { out: 'something else' }]),
      'Stopped: docker-compose.override.yml does not read back as written',
    ],
    ['compose pull', (host) => (host.answers['compose-pull'] = { code: 1, err: 'pull access denied\n' }), 'Stopped: docker compose pull failed'],
    ['restart backup', (host) => (host.answers['restart-backup'] = { code: 1, err: 'database is locked\n' }), 'Stopped: the backup at the restart failed'],
  ]
  for (const migrations of [false, true])
    for (const [name, arrange, reason] of failures) {
      const host = new FakeHost()
      if (migrations) host.dryRun = migratingReport
      arrange(host)
      const { deps: d, said } = deps(host)

      expect(await deploy(['abc1234', '--yes'], env, d), name).toBe(1)
      expect(
        said.find((line) => line.startsWith('Stopped: ')),
        name,
      ).toMatch(failing(reason))
      expect(steps(host), name).not.toContain('up')
      expect(said.slice(-2), name).toEqual([
        'Nothing was rolled back. To go back to sha-0d1e2f3 (the override as it was): the service was not restarted, so it runs sha-0d1e2f3 on its database as it was.',
        `  ${rollback}`,
      ])
    }
})

test('a failure from the restart on stops there and prints how to go back, which it never runs: the override alone when no migration ran', async () => {
  const failures: [string, (host: FakeHost) => void, string][] = [
    ['up', (host) => (host.answers.up = { code: 1, err: 'Error response from daemon\n' }), 'Stopped: docker compose up -d failed'],
    ['unhealthy', (host) => (host.containers = [container('starting'), container('unhealthy')]), 'Stopped: pumpernickel is unhealthy'],
    [
      'restarting',
      (host) => (host.containers = [container('starting', { status: 'restarting', restarts: 1 })]),
      'Stopped: pumpernickel stopped (restarting, 1 restart)',
    ],
    [
      'another image',
      (host) => (host.containers = [container('healthy', { image: 'ghcr.io/mtunix/pumpernickel:sha-0d1e2f3' })]),
      `Stopped: pumpernickel runs ghcr.io/mtunix/pumpernickel:sha-0d1e2f3, not ${image}`,
    ],
    ['timeout', (host) => (host.containers = [container('starting')]), 'Stopped: pumpernickel was not healthy within 300 s (starting)'],
    [
      'no healthcheck',
      (host) => (host.containers = [JSON.stringify({ image, restarts: 0, state: { Status: 'running' } })]),
      'Stopped: pumpernickel has no healthcheck',
    ],
    ['ps', (host) => (host.answers.ps = { out: 'c0ffee\nbadc0de\n' }), 'Stopped: docker compose ps lists 2 containers of pumpernickel'],
    [
      'version',
      (host) => (host.answers.health = { out: '{"ok":true,"version":"0.3.1-edge+0d1e2f3"}' }),
      'Stopped: the server reports the version 0.3.1-edge+0d1e2f3',
    ],
    ['health', (host) => (host.answers.health = { code: 1, err: 'fetch failed\n' }), 'Stopped: /api/health did not answer'],
    ['rows', (host) => (host.after = { ...counts, set_logs: 119 }), 'Stopped: fewer rows than at the restart in set_logs'],
    [
      'rows of the backup unread',
      (host) => (host.answers['counts-restart'] = { code: 1, err: 'There is no database at /data/x.\n' }),
      'Stopped: the rows of the backup at the restart could not be counted',
    ],
    [
      'rows of the backup no counts',
      (host) => (host.answers['counts-restart'] = { out: 'Usage: …' }),
      'Stopped: the rows of the backup at the restart could not be counted',
    ],
    ['rows unread', (host) => (host.answers['counts-after'] = { code: 1, err: 'database is locked\n' }), 'Stopped: the rows could not be counted'],
    ['a command that hangs', (host) => (host.answers.health = { timedOut: true }), 'Stopped: the command did not finish within 600 s'],
  ]
  for (const [name, arrange, reason] of failures) {
    const host = new FakeHost()
    arrange(host)
    const { deps: d, said } = deps(host)

    expect(await deploy(['abc1234', '--yes'], env, d), name).toBe(1)
    expect(
      said.find((line) => line.startsWith('Stopped: ')),
      name,
    ).toMatch(failing(reason))
    expect(said.slice(-3), name).toEqual([
      'Nothing was rolled back. To go back to sha-0d1e2f3 (the override as it was, and a restart): sha-abc1234 ran no migration (the dry run had none to apply), so the database stays as it is.',
      `  ${rollback}`,
      `The database at the restart: /srv/data/training.db.bak-${label}-restart.`,
    ])
    expect(
      host.commands.some((command) => command.startsWith('cp -p docker-compose.override.yml.bak-')),
      name,
    ).toBe(false)
  }
})

test('a failure from the restart on, after migrations: the way back puts the database at the restart back too, and says what is lost', async () => {
  for (const arrange of [
    (host: FakeHost) => (host.answers.up = { code: 1, err: 'Error response from daemon\n' }),
    (host: FakeHost) => (host.containers = [container('unhealthy')]),
    (host: FakeHost) => (host.after = { ...counts, set_logs: 119 }),
  ]) {
    const host = new FakeHost()
    host.dryRun = migratingReport
    arrange(host)
    const { deps: d, said } = deps(host)

    expect(await deploy(['abc1234', '--yes'], env, d)).toBe(1)
    expect(said.slice(-3)).toEqual([
      'Nothing was rolled back. sha-abc1234 may have migrated the database when it started (the dry run applied migrations to its copy), and sha-0d1e2f3 may not work with it.',
      'To go back to sha-0d1e2f3, the database goes back to the backup at the restart too (what was written since then is lost): the service stopped, the backup in place of training.db (its -wal and -shm removed), the override as it was, and a restart:',
      `  ${fullReturn}`,
    ])
    expect(host.commands.some((command) => command.includes('compose stop'))).toBe(false)
  }
})

test('a container that exited: stopped at once, with its restarts', async () => {
  const host = new FakeHost()
  host.containers = [container('starting', { status: 'exited', restarts: 0 })]
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(1)
  expect(host.commands.filter((command) => command === inspect)).toHaveLength(1)
  expect(said).toContain('Stopped: pumpernickel stopped (exited, 0 restarts): docker compose logs pumpernickel says why.')
})

test('fewer rows after the restart: the message names the purge of deleted accounts at the start, and how to tell', async () => {
  const host = new FakeHost()
  host.after = { ...counts, plans: 1, users: 1 }
  host.before = { ...counts, users: 2 }
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(1)
  expect(said).toContain(
    'Stopped: fewer rows than at the restart in plans, users: if nobody deleted any meanwhile, the new version lost them. Or the server, as it started, removed accounts deleted 30 days ago, with all their data (users has fewer rows too): it did if sudo -n docker compose logs pumpernickel | grep \'deleted account\' finds "Removed … deleted account".',
  )
})

test('waiting for healthy: a look every 5 s, for DEPLOY_HEALTH_TIMEOUT seconds', async () => {
  const host = new FakeHost()
  host.containers = [container('starting')]
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], { ...env, DEPLOY_HEALTH_TIMEOUT: '30' }, d)).toBe(1)
  expect(host.commands.filter((command) => command === inspect)).toHaveLength(7) // at 0, 5, …, 30 s
  expect(said).toContain('Stopped: pumpernickel was not healthy within 30 s (starting): docker compose logs pumpernickel says why.')
})

test('no container yet: asked again until there is one', async () => {
  const host = new FakeHost()
  host.answers.ps = [{ out: '' }, { out: '\n' }]
  host.after = { ...counts }
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(0)
  expect(host.commands.filter((command) => command === 'sudo -n docker compose ps -a -q pumpernickel')).toHaveLength(3)
  expect(said).toContain('  no container yet (0 s)')
  expect(said).toContain('Rows, at the restart → now: no table changed')
})

test('fewer rows after the restart only in what the server prunes at its start (ended sign-ins, old idempotency keys): said, and no failure', async () => {
  const host = new FakeHost()
  host.after = { ...counts, sessions: 3 }
  const { deps: d, said } = deps(host)

  expect(await deploy(['abc1234', '--yes'], env, d)).toBe(0)
  expect(said).toContain('- sessions: 4 → 3 (fewer): the server removes what has ended of these when it starts')
})

test('the tables the server prunes at its start are tables of the database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-deploy-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'training.db')
  await (await openSqlite(path)).close()
  expect(Object.keys(countRows(path))).toEqual(expect.arrayContaining([...prunedAtStart]))
})

test('the pin: refused before anything else runs when the override has none, several, or not a commit; or already the one to deploy', async () => {
  const cases: [string, string][] = [
    ['services:\n  pumpernickel:\n    ports: []\n', 'Stopped: docker-compose.override.yml has no image: line for ghcr.io/mtunix/pumpernickel'],
    [override('0d1e2f3') + '  other:\n    image: ghcr.io/mtunix/pumpernickel:edge\n', 'Stopped: docker-compose.override.yml has 2 image: lines for'],
    [override('0d1e2f3').replace('sha-0d1e2f3', 'latest'), 'Stopped: docker-compose.override.yml pins ghcr.io/mtunix/pumpernickel:latest on line 3'],
    [override('abc1234'), 'Stopped: docker-compose.override.yml pins sha-abc1234 already'],
  ]
  for (const [content, reason] of cases) {
    const host = new FakeHost()
    host.override = content
    const { deps: d, said } = deps(host)

    expect(await deploy(['abc1234', '--yes'], env, d), content).toBe(1)
    expect(host.commands, content).toEqual(['cat docker-compose.override.yml'])
    expect(
      said.find((line) => line.startsWith('Stopped: ')),
      content,
    ).toContain(reason)
    expect(said.at(-1)).toBe('The host is as it was.')
  }
})

test('findPin: the one image: line naming the image, pinned to a commit; withPin changes its tag alone', () => {
  const content = override('0d1e2f3')
  const pin = findPin(content, 'ghcr.io/mtunix/pumpernickel')
  expect(pin).toEqual({ line: 2, sha: '0d1e2f3', comment: true })
  expect(withPin(content, pin as { line: number; sha: string }, 'abc1234')).toBe(override('abc1234'))

  // Another service's image, and a line commented out, don't count; a line without a comment, or with CRLF, does.
  const others =
    'services:\n  proxy:\n    image: caddy:2\n  pumpernickel:\n    # image: ghcr.io/mtunix/pumpernickel:latest\n    image: ghcr.io/mtunix/pumpernickel:sha-0d1e2f3\r\n'
  expect(findPin(others, 'ghcr.io/mtunix/pumpernickel')).toEqual({ line: 5, sha: '0d1e2f3', comment: false })
  expect(withPin(others, { line: 5, sha: '0d1e2f3' }, 'abc1234')).toBe(others.replace('sha-0d1e2f3', 'sha-abc1234'))
  // An image whose name only starts with this one's is another image.
  expect(findPin('    image: ghcr.io/mtunix/pumpernickel-dev:sha-0d1e2f3\n', 'ghcr.io/mtunix/pumpernickel')).toEqual({
    problem: 'docker-compose.override.yml has no image: line for ghcr.io/mtunix/pumpernickel: pin one, e.g. "image: ghcr.io/mtunix/pumpernickel:sha-<commit>".',
  })
  // Not a pin this script changes: a tag, a digest, quotes, something after the tag.
  for (const line of [
    'image: ghcr.io/mtunix/pumpernickel',
    'image: ghcr.io/mtunix/pumpernickel:edge',
    'image: ghcr.io/mtunix/pumpernickel:sha-0d1e2f',
    'image: ghcr.io/mtunix/pumpernickel@sha256:1234',
    'image: "ghcr.io/mtunix/pumpernickel:sha-0d1e2f3"',
    'image: ghcr.io/mtunix/pumpernickel:sha-0d1e2f3 extra',
  ])
    expect(findPin(`services:\n  pumpernickel:\n    ${line}\n`, 'ghcr.io/mtunix/pumpernickel'), line).toEqual({
      problem: expect.stringMatching(/^docker-compose\.override\.yml (pins .* on line 3, not a commit|has no image: line)/),
    })
})

test('--yes: without it the deploy asks before it changes anything, and stops unless the answer is yes', async () => {
  for (const [answer, code] of [
    ['y', 0],
    ['Yes', 0],
    ['n', 1],
    ['', 1],
  ] as const) {
    const host = new FakeHost()
    const asked: string[] = []
    const { deps: d, said } = deps(host, {
      ask: async (question) => {
        asked.push(question)
        expect(steps(host)).toEqual(['read', 'pull', 'backup', 'dry-run'])
        return answer
      },
    })

    expect(await deploy(['abc1234'], env, d), answer).toBe(code)
    expect(asked).toEqual(['Restart pumpernickel on sha-abc1234 (it runs sha-0d1e2f3 now)? [y/N] '])
    if (code === 1) {
      expect(steps(host)).toEqual(['read', 'pull', 'backup', 'dry-run'])
      expect(said).toContain('Stopped: not confirmed.')
      expect(said.at(-1)).toBe(`The host is as it was, but for the backup /srv/data/training.db.bak-${label}.`)
    }
  }
})

test('--yes never asks; without it and without a terminal to ask on, nothing runs', async () => {
  const host = new FakeHost()
  const never = async () => {
    throw new Error('asked')
  }
  expect(await deploy(['--yes', 'abc1234'], env, deps(host, { ask: never }).deps)).toBe(0)

  const idle = new FakeHost()
  const { deps: d, said } = deps(idle) // no ask: stdin is no terminal
  expect(await deploy(['abc1234'], env, d)).toBe(2)
  expect(idle.commands).toEqual([])
  expect(said[0]).toBe('Not a terminal to ask on: pass --yes to deploy without asking.')
})

test('the usage: a commit is 7 to 40 hex digits; the settings that must be there, and be right', async () => {
  const cases: [string[], Record<string, string>, string][] = [
    [[], env, 'Usage: node scripts/deploy.ts <commit> [--yes]'],
    [['abc123', '--yes'], env, 'The commit must be 7 to 40 hex digits, e.g. abc1234.'],
    [['abc1234', 'def5678', '--yes'], env, 'Usage: node scripts/deploy.ts <commit> [--yes]'],
    [['abc1234', '--force'], env, 'Usage: node scripts/deploy.ts <commit> [--yes]'],
    [['abc1234', '--yes'], { ...env, DEPLOY_SSH: '' }, 'DEPLOY_SSH is not set: the ssh destination of the host (user@host, or a Host of ~/.ssh/config).'],
    [['abc1234', '--yes'], { ...env, DEPLOY_SSH: '-oProxyCommand=x' }, 'DEPLOY_SSH must not start with "-".'],
    [
      ['abc1234', '--yes'],
      { ...env, DEPLOY_STACK: '' },
      'DEPLOY_STACK is not set: the folder on the host with docker-compose.yml and its override (an absolute path).',
    ],
    [['abc1234', '--yes'], { ...env, DEPLOY_STACK: 'stack' }, 'DEPLOY_STACK must be an absolute path.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_DATA: '' }, "DEPLOY_DATA is not set: the host's folder the service has at /data (an absolute path)."],
    [['abc1234', '--yes'], { ...env, DEPLOY_DATA: 'data' }, 'DEPLOY_DATA must be an absolute path.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_DATA: '/' }, 'DEPLOY_DATA must be a folder below /, not / itself.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_DATA: '///' }, 'DEPLOY_DATA must be a folder below /, not / itself.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_SERVICE: 'a b' }, 'DEPLOY_SERVICE must be a service name of the compose file.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_IMAGE: 'ghcr.io/mtunix/pumpernickel:edge' }, 'DEPLOY_IMAGE must be an image name without a tag or digest.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_SUDO: 'yes' }, 'DEPLOY_SUDO must be 1 (docker through sudo -n, the default) or 0.'],
    [['abc1234', '--yes'], { ...env, DEPLOY_HEALTH_TIMEOUT: '0' }, 'DEPLOY_HEALTH_TIMEOUT must be a whole number of seconds, at least 1.'],
  ]
  for (const [args, settings, problem] of cases) {
    const host = new FakeHost()
    const { deps: d, said } = deps(host, { ask: async () => 'y' })
    expect(await deploy(args, settings, d), problem).toBe(2)
    expect(said[0], problem).toBe(problem)
    expect(said, problem).toContain('Usage: node scripts/deploy.ts <commit> [--yes]')
    expect(host.commands, problem).toEqual([])
  }
})

test('shellQuote: a word as the remote shell reads it', () => {
  expect(shellQuote('docker')).toBe('docker')
  expect(shellQuote('/srv/data:/data')).toBe('/srv/data:/data')
  expect(shellQuote('user@host')).toBe('user@host')
  expect(shellQuote('my stack')).toBe("'my stack'")
  expect(shellQuote("it's")).toBe("'it'\\''s'")
  expect(shellQuote('')).toBe("''")
  expect(shellQuote('$HOME;rm -rf /')).toBe("'$HOME;rm -rf /'")
})

test('sshArgv: ssh that never asks for a password, gives up on a host that is gone, and runs the command in the stack folder', () => {
  expect(sshArgv('deploy@pi.example', '/srv/my stack', 'cat docker-compose.override.yml')).toEqual([
    'ssh',
    '-o',
    'BatchMode=yes',
    '-o',
    'ConnectTimeout=15',
    '-o',
    'ServerAliveInterval=15',
    '-o',
    'ServerAliveCountMax=4',
    '--',
    'deploy@pi.example',
    "cd '/srv/my stack' && cat docker-compose.override.yml",
  ])
})

test('spawnRunner: runs a program, hands it the input, and gives back its exit code and output', async () => {
  const run = spawnRunner()
  expect(await run(['sh', '-c', 'cat; echo oops >&2; exit 3'], 'image: x\n')).toEqual({ code: 3, out: 'image: x\n', err: 'oops\n' })
  expect(await run(['sh', '-c', 'cat; echo done'])).toEqual({ code: 0, out: 'done\n', err: '' }) // no input: nothing to read
  await expect(run(['pumpernickel-no-such-program'])).rejects.toThrow(/ENOENT/)
})

test('spawnRunner: a program that runs longer than the timeout is stopped, and said to be', async () => {
  const run = spawnRunner({ timeoutMs: 200 })
  const start = Date.now()
  expect(await run(['sh', '-c', 'echo started; sleep 10'])).toEqual({ code: 1, out: 'started\n', err: '', timedOut: true })
  expect(Date.now() - start).toBeLessThan(5000)
  expect(await run(['sh', '-c', 'echo quick'])).toEqual({ code: 0, out: 'quick\n', err: '' })
})
