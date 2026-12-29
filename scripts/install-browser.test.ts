import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const script = path.join(import.meta.dirname, 'install-browser.sh')

let dir: string
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), 'install-browser-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Runs the script on a machine whose sudo, dpkg and npx are stand-ins; packages: what installing them does, a try each. */
function install(...packages: ('ok' | 'slow' | 'fails')[]) {
  const command = (name: string, lines: string) => {
    writeFileSync(path.join(dir, name), `#!/bin/bash\n${lines}\n`)
    chmodSync(path.join(dir, name), 0o755)
  }
  const mirrors = path.join(dir, 'apt-mirrors.txt')
  writeFileSync(mirrors, 'http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://archive.ubuntu.com/ubuntu/\tpriority:2\n')
  writeFileSync(path.join(dir, 'tries'), packages.join('\n') + '\n')
  command('sudo', 'exec "$@"')
  command('dpkg', '')
  command(
    'npx',
    `echo "$* $(grep -c azure '${mirrors}')" >> '${dir}/log'
    [ "$2" = install-deps ] || exit 0
    try=$(head -1 '${dir}/tries'); sed -i 1d '${dir}/tries'
    case $try in slow) exec sleep 30 ;; fails) exit 1 ;; esac`,
  )
  const { status } = spawnSync('bash', [script, 'webkit'], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, APT_MIRRORS: mirrors, TRY_SECONDS: '1' },
    encoding: 'utf8',
  })
  const log = path.join(dir, 'log')
  return { status, ran: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] }
}

// (The number after each command: the lines of the mirror list that name Azure's mirror.)
const packagesFromAzure = 'playwright install-deps webkit 1'
const packagesFromElsewhere = 'playwright install-deps webkit 0'

test('the packages, then the browser', () => {
  expect(install('ok')).toEqual({ status: 0, ran: [packagesFromAzure, 'playwright install --only-shell webkit 1'] })
})

test("packages that take too long are stopped and asked for again, without Azure's mirror", () => {
  expect(install('slow', 'ok')).toEqual({
    status: 0,
    ran: [packagesFromAzure, packagesFromElsewhere, 'playwright install --only-shell webkit 0'],
  })
})

test('packages that fail three times fail the step, without a browser', () => {
  expect(install('fails', 'fails', 'fails')).toEqual({ status: 1, ran: [packagesFromAzure, packagesFromElsewhere, packagesFromElsewhere] })
})
