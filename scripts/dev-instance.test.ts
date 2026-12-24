import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { freePort, instanceOptions, portFree, run, startInstance } from './dev-instance.ts'

describe('the options', () => {
  test('none: a build, a free port, no made-up data, the folder removed at the end', () => {
    expect(instanceOptions([])).toEqual({ options: { port: undefined, seed: false, build: true, keep: false } })
  })

  test('--port, --seed, --no-build and --keep', () => {
    expect(instanceOptions(['--port', '4123', '--seed', '--no-build', '--keep'])).toEqual({ options: { port: 4123, seed: true, build: false, keep: true } })
    expect(instanceOptions(['--port=4124'])).toMatchObject({ options: { port: 4124 } })
  })

  test.each([['0'], ['65536'], ['12a'], ['-1'], ['3.5'], ['']])('a port that is no port (%j): the usage, exit 2', (port) => {
    const answer = instanceOptions(['--port', port])
    expect(answer).toMatchObject({ exit: 2 })
    expect((answer as { text: string }).text).toContain('Usage: node scripts/dev-instance.ts')
  })

  test.each([[['--seeds']], [['training']], [['--port']], [['--seed=yes']]])('an option or argument it has not (%j): the usage, exit 2', (args) => {
    expect(instanceOptions(args)).toMatchObject({ exit: 2, text: expect.stringContaining('Usage: node scripts/dev-instance.ts') })
  })

  test('--help: the usage, exit 0', () => {
    expect(instanceOptions(['--help'])).toMatchObject({ exit: 0, text: expect.stringContaining('Usage: node scripts/dev-instance.ts') })
  })
})

describe('the port', () => {
  test('a free one can be listened on', async () => {
    const port = await freePort()
    expect(port).toBeGreaterThan(0)
    const server = createServer()
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, resolve))
    await new Promise((resolve) => server.close(resolve))
  })

  test('a free one is below the ports the system hands out by itself, so no listen(0) or connection takes it first', async () => {
    // From 32768 on, on Linux; from 49152 on, elsewhere. A test run's other files take those all the time: one took a
    // port between freePort and the fake server's listen, which then failed with EADDRINUSE (CI, 2026-12-24).
    for (let i = 0; i < 20; i++) {
      const port = await freePort()
      expect(port).toBeGreaterThanOrEqual(20_000)
      expect(port).toBeLessThan(32_768)
    }
  })

  test('one something listens on is not free; it is again once that stopped', async () => {
    const server = createServer()
    await new Promise<void>((resolve) => server.listen(0, resolve))
    const { port } = server.address() as { port: number }
    expect(await portFree(port)).toBe(false)
    await new Promise((resolve) => server.close(resolve))
    expect(await portFree(port)).toBe(true)
  })
})

/**
 * A folder for the instances' data folders (parent), and one for the fakes: scripts run by Node as server/main.ts
 * and npm run build are, and the scripts that run startInstance or the whole script (run) in a process of their own.
 */
function setUp() {
  const parent = mkdtempSync(join(tmpdir(), 'pumpernickel-devtest-'))
  onTestFinished(() => rmSync(parent, { recursive: true, force: true }))
  const fakes = mkdtempSync(join(tmpdir(), 'pumpernickel-devtest-fakes-'))
  onTestFinished(() => rmSync(fakes, { recursive: true, force: true }))
  const script = (name: string, code: string) => {
    writeFileSync(join(fakes, name), code)
    return join(fakes, name)
  }
  // Answers /api/health on LISTEN_ADDRESS:PORT, and writes the environment it was given next to its database.
  const healthy = `
    import { createServer } from 'node:http'
    import { writeFileSync } from 'node:fs'
    import { dirname, join } from 'node:path'
    writeFileSync(join(dirname(process.env.DB_PATH), 'env.json'), JSON.stringify(process.env))
    writeFileSync(process.env.DB_PATH, '')
    const server = createServer((req, res) => res.writeHead(req.url === '/api/health' ? 200 : 404).end())
    server.listen(Number(process.env.PORT), process.env.LISTEN_ADDRESS)
    process.on('SIGTERM', () => server.close(() => process.exit(0)))
  `
  return {
    parent,
    fakes,
    healthy: script('healthy.mjs', healthy),
    // Ends at once, as a server whose database can't be opened does (its error is on the test's stderr).
    failing: script('failing.mjs', `console.error('failing.mjs, a fake server: ends before it answers'); process.exit(1)`),
    // Answers, but takes no notice of SIGTERM.
    stubborn: script('stubborn.mjs', healthy.replace(/process\.on\('SIGTERM'[^\n]*/, `process.on('SIGTERM', () => {})`)),
    // Takes connections and never answers them, as a server stuck in its start.
    silent: script(
      'silent.mjs',
      `import { createServer } from 'node:net'; createServer(() => {}).listen(Number(process.env.PORT), process.env.LISTEN_ADDRESS)`,
    ),
    // Answers, then ends a second later by itself.
    brief: script('brief.mjs', `${healthy}\nsetTimeout(() => process.exit(0), 1_000)`),
    builds: {
      // Builds nothing, at once (the fake servers serve no client).
      quick: script('quick-build.mjs', ''),
      failing: script('failing-build.mjs', `console.error('src/main.tsx: a fake error'); process.exit(3)`),
      // Runs on with a process of its own, as npm runs sh, which runs vite; writes both pids to BUILD_PIDS.
      slow: script(
        'slow-build.mjs',
        `import { spawn } from 'node:child_process'
         import { writeFileSync } from 'node:fs'
         const vite = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
         writeFileSync(process.env.BUILD_PIDS, JSON.stringify([process.pid, vite.pid]))
         setInterval(() => {}, 1000)`,
      ),
    },
    /**
     * Runs code as a Node script with freePort, run and startInstance imported, in a process of its own (its own
     * signals and exit); its output as it comes, its exit code once it ended.
     */
    process(code: string, env: NodeJS.ProcessEnv = {}) {
      const file = join(fakes, `script-${readdirSync(fakes).length}.mjs`)
      const module = pathToFileURL(join(import.meta.dirname, 'dev-instance.ts')).href
      writeFileSync(file, `import { freePort, run, startInstance } from ${JSON.stringify(module)}\n${code}`)
      const child = spawn(process.execPath, [file], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
      onTestFinished(() => void child.kill('SIGKILL'))
      let output = ''
      child.stdout.on('data', (chunk) => (output += chunk))
      child.stderr.on('data', (chunk) => (output += chunk))
      // 'close': it ended and its output is all in.
      let ended: { code: number | null } | undefined
      const exited = new Promise<number | null>((resolve) =>
        child.once('close', (code) => {
          ended = { code }
          resolve(code)
        }),
      )
      return {
        pid: child.pid!,
        exited,
        output: () => output,
        /** The first match of pattern in its output, once there; fails with its output if it ended without one. */
        printed: (pattern: RegExp) =>
          until(() => {
            const found = output.match(pattern)?.[0]
            if (found === undefined && ended) throw new Error(`It ended (exit code ${ended.code}) without printing ${pattern}:\n${output}`)
            return found
          }),
      }
    },
  }
}

/** Waits until check gives something, and gives it; fails after 15 s. */
async function until<T>(check: () => T | undefined, ms = 15_000): Promise<T> {
  const deadline = Date.now() + ms
  for (;;) {
    const value = check()
    if (value !== undefined && value !== false) return value
    if (Date.now() > deadline) throw new Error(`Not there within ${ms / 1000} s.`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

/** Whether process pid runs (a zombie, ended but not yet collected by its parent, doesn't). */
function running(pid: number) {
  try {
    process.kill(pid, 0)
  } catch {
    return false
  }
  try {
    return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1)?.[0] !== 'Z'
  } catch {
    return true // no /proc (macOS)
  }
}

/** Whether process pid is gone within ms. */
const goneWithin = (pid: number, ms = 5_000) =>
  until(() => !running(pid), ms).then(
    () => true,
    () => false,
  )

/** When process pid started (the 22nd field of /proc/<pid>/stat: clock ticks since boot), to tell it from a later one. */
function startOf(pid: number) {
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
  return Number(stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19])
}

/** Kills each of pids if it still runs, once the test ended (a group with group). */
function killAfterwards(pids: number[], { group = false } = {}) {
  onTestFinished(() => {
    for (const pid of pids)
      try {
        process.kill(group ? -pid : pid, 'SIGKILL')
      } catch {
        // gone already
      }
  })
}

/** The pid of a process that has ended. */
async function endedPid() {
  const child = spawn(process.execPath, ['-e', ''])
  await new Promise((resolve) => child.once('close', resolve))
  return child.pid!
}

const quoted = JSON.stringify

describe('the instance', () => {
  test("serves on 127.0.0.1 at the port, with a fresh data folder of its own and none of the shell's settings", async () => {
    const { parent, healthy } = setUp()
    const port = await freePort()
    const shell = { PATH: process.env.PATH, HOME: '/home/someone', DATABASE_URL: 'postgres://db.example/real', AUTH: 'none', OIDC_ISSUER: 'https://id.example' }
    const instance = await startInstance({ port, server: healthy, env: shell, parent })
    onTestFinished(() => instance.stop())
    expect(instance.url).toBe(`http://localhost:${port}`)
    expect((await fetch(`${instance.url}/api/health`)).status).toBe(200)
    expect(readdirSync(parent)).toEqual([instance.dir.slice(parent.length + 1)])
    const env = JSON.parse(readFileSync(join(instance.dir, 'env.json'), 'utf8'))
    expect(env).toMatchObject({
      PATH: process.env.PATH,
      HOME: '/home/someone',
      LISTEN_ADDRESS: '127.0.0.1',
      DB_PATH: join(instance.dir, 'training.db'),
      PORT: String(port),
      PUBLIC_URL: instance.url,
      TZ: 'Europe/Berlin',
      FOOD_IMPORT: 'off',
      RATE_LIMIT: 'off',
      ADMIN_USERNAME: 'anna',
      ADMIN_PASSWORD: 'rye bread every morning',
    })
    for (const name of ['DATABASE_URL', 'AUTH', 'OIDC_ISSUER', 'CLIENT_DIR']) expect(env).not.toHaveProperty(name)
  })

  test("with a build: built into its data folder, which the server serves (not the checkout's dist/)", async () => {
    const { parent, healthy, builds } = setUp()
    const instance = await startInstance({ port: await freePort(), server: healthy, env: {}, parent, build: [process.execPath, builds.quick] })
    onTestFinished(() => instance.stop())
    expect(JSON.parse(readFileSync(join(instance.dir, 'env.json'), 'utf8'))).toMatchObject({ CLIENT_DIR: join(instance.dir, 'client') })
  })

  test('a build that fails: refused with its output, leaving nothing behind', async () => {
    const { parent, healthy, builds } = setUp()
    const start = startInstance({ port: await freePort(), server: healthy, env: {}, parent, build: [process.execPath, builds.failing] })
    await expect(start).rejects.toThrow('The build failed (exit code 3):\nsrc/main.tsx: a fake error')
    expect(readdirSync(parent)).toEqual([])
  })

  test('stopped, the server ends and its data folder goes', async () => {
    const { parent, healthy } = setUp()
    const instance = await startInstance({ port: await freePort(), server: healthy, env: {}, parent })
    await instance.stop()
    expect(running(instance.pid)).toBe(false)
    expect(existsSync(instance.dir)).toBe(false)
    expect(await instance.exited).toBe(0)
  })

  test('with keep, the data folder stays', async () => {
    const { parent, healthy } = setUp()
    const instance = await startInstance({ port: await freePort(), server: healthy, env: {}, parent, keep: true })
    await instance.stop()
    expect(running(instance.pid)).toBe(false)
    expect(existsSync(join(instance.dir, 'training.db'))).toBe(true)
  })

  test('a server that ends by itself takes its data folder with it', async () => {
    const { parent, healthy } = setUp()
    const instance = await startInstance({ port: await freePort(), server: healthy, env: {}, parent })
    process.kill(instance.pid, 'SIGTERM')
    expect(await instance.exited).toBe(0)
    expect(instance.ended).toBe(true)
    expect(existsSync(instance.dir)).toBe(false)
  })

  test('a server that ends before it answers: the start fails, saying so, and leaves nothing behind', async () => {
    const { parent, failing } = setUp()
    await expect(startInstance({ port: await freePort(), server: failing, env: {}, parent })).rejects.toThrow(
      'The server ended (exit code 1) before it answered',
    )
    expect(readdirSync(parent)).toEqual([])
  })

  test('a server that never answers: the start gives up once its time is up, leaving nothing behind', async () => {
    const { parent, silent } = setUp()
    const instance = startInstance({ port: await freePort(), server: silent, env: {}, parent, timeoutMs: 1_000, graceMs: 300 })
    await expect(instance).rejects.toThrow('The server did not answer within 1 s.')
    expect(readdirSync(parent)).toEqual([])
  })

  test('a port something listens on already: refused before a server starts, leaving nothing behind', async () => {
    const { parent, healthy } = setUp()
    const other = createServer()
    await new Promise<void>((resolve) => other.listen(0, resolve))
    onTestFinished(() => void other.close())
    const { port } = other.address() as { port: number }
    await expect(startInstance({ port, server: healthy, env: {}, parent })).rejects.toThrow(`Port ${port} is in use`)
    expect(readdirSync(parent)).toEqual([])
  })

  test('a server that takes no notice of SIGTERM is killed once the grace time is up', async () => {
    const { parent, stubborn } = setUp()
    const instance = await startInstance({ port: await freePort(), server: stubborn, env: {}, parent, graceMs: 300 })
    await instance.stop()
    expect(running(instance.pid)).toBe(false)
    expect(existsSync(instance.dir)).toBe(false)
  })
})

describe('the instance and the script that started it', () => {
  test('the server ends with its script, even one killed with SIGKILL; the next start sweeps the folder', async () => {
    const { parent, healthy, process: script } = setUp()
    const started = script(`
      const instance = await startInstance({ port: await freePort(), server: ${quoted(healthy)}, env: {}, parent: ${quoted(parent)} })
      console.log(JSON.stringify({ pid: instance.pid, dir: instance.dir }))
      setInterval(() => {}, 1000)
    `)
    const { pid, dir } = JSON.parse(await started.printed(/^\{.*\}$/m))
    expect(running(pid)).toBe(true)
    process.kill(started.pid, 'SIGKILL')
    expect(await goneWithin(pid)).toBe(true)
    expect(existsSync(dir)).toBe(true) // nobody was left to remove it
    const next = await startInstance({ port: await freePort(), server: healthy, env: {}, parent })
    onTestFinished(() => next.stop())
    expect(existsSync(dir)).toBe(false)
  }, 30_000)

  test('a start sweeps the folders of instances that are gone, and only those', async () => {
    const { parent, healthy } = setUp()
    const ended = await endedPid()
    const folder = (name: string, record?: object) => {
      mkdirSync(join(parent, name))
      if (record) writeFileSync(join(parent, name, 'instance.json'), JSON.stringify(record))
      return join(parent, name)
    }
    const me = { pid: process.pid, start: startOf(process.pid) }
    const dead = { pid: ended }
    // A build's process group whose leader (npm) has ended while the rest (vite) runs on.
    const leader = spawn(
      process.execPath,
      ['-e', `require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).unref()`],
      { detached: true, stdio: 'ignore' },
    )
    killAfterwards([leader.pid!], { group: true })
    await new Promise((resolve) => leader.once('close', resolve))
    // A build's group of zombies alone: ended, not yet collected (its parent, here stopped, collects them).
    const parentOfZombie = spawn(
      process.execPath,
      [
        '-e',
        `const zombie = require('node:child_process').spawn('sh', ['-c', 'sleep 0.3'], { detached: true, stdio: 'ignore' })
         require('node:fs').writeSync(1, String(zombie.pid))
         process.kill(process.pid, 'SIGSTOP')`,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    )
    killAfterwards([parentOfZombie.pid!])
    const zombie = Number(await new Promise<string>((resolve) => parentOfZombie.stdout.once('data', (chunk) => resolve(String(chunk)))))
    await until(() => readFileSync(`/proc/${zombie}/stat`, 'utf8').split(') ')[1][0] === 'Z')
    const gone = {
      gone: folder('pumpernickel-instance-gone', { script: dead, server: dead, keep: false }),
      unstarted: folder('pumpernickel-instance-unstarted', { script: dead, keep: false }),
      built: folder('pumpernickel-instance-built', { script: dead, build: dead, keep: false }),
      zombies: folder('pumpernickel-instance-zombies', { script: dead, build: { pid: zombie }, keep: false }),
      // The pid is another process's now: one started at another time.
      reused: folder('pumpernickel-instance-reused', { script: { ...me, start: me.start - 1 }, server: { ...me, start: me.start + 1 }, keep: false }),
      // Written before records had start times: a bare pid.
      older: folder('pumpernickel-instance-older', { script: ended, server: ended, keep: false }),
    }
    const left = {
      kept: folder('pumpernickel-instance-kept', { script: dead, server: dead, keep: true }),
      script: folder('pumpernickel-instance-script', { script: me, keep: false }),
      server: folder('pumpernickel-instance-server', { script: dead, server: me, keep: false }),
      building: folder('pumpernickel-instance-building', { script: dead, build: { pid: leader.pid! }, keep: false }),
      older: folder('pumpernickel-instance-older-running', { script: process.pid, keep: false }),
      // No record, or none it can read: not one of these, or one being made.
      none: folder('pumpernickel-instance-none'),
      null: folder('pumpernickel-instance-null', null as unknown as object),
      empty: folder('pumpernickel-instance-empty', {}),
      unkept: folder('pumpernickel-instance-unkept', { script: dead }),
      text: folder('pumpernickel-instance-text', { script: 'anna', keep: false }),
      other: folder('something-else', { script: dead, keep: false }),
    }
    writeFileSync(join(left.none, 'training.db'), '')
    writeFileSync(join(left.null, 'instance.json'), 'null')
    const instance = await startInstance({ port: await freePort(), server: healthy, env: {}, parent })
    onTestFinished(() => instance.stop())
    for (const [name, dir] of Object.entries(gone)) expect(existsSync(dir), name).toBe(false)
    for (const [name, dir] of Object.entries(left)) expect(existsSync(dir), name).toBe(true)
    expect(JSON.parse(readFileSync(join(instance.dir, 'instance.json'), 'utf8'))).toEqual({
      script: me,
      server: { pid: instance.pid, start: startOf(instance.pid) },
      keep: false,
    })
  })

  test('a script killed while building leaves its folder to the build until that ends; the next start after sweeps it', async () => {
    const { parent, healthy, builds, fakes, process: script } = setUp()
    const pids = join(fakes, 'build-pids.json')
    const started = script(
      `await startInstance({ port: await freePort(), server: ${quoted(healthy)}, build: [process.execPath, ${quoted(builds.slow)}], env: {}, parent: ${quoted(parent)} })`,
      { BUILD_PIDS: pids },
    )
    const [build, vite] = JSON.parse(await until(() => (existsSync(pids) ? readFileSync(pids, 'utf8') || undefined : undefined)))
    killAfterwards([build, vite])
    const [folder] = readdirSync(parent)
    process.kill(started.pid, 'SIGKILL')
    await started.exited
    // The build runs on, in a group of its own (as vite does, writing into the folder).
    expect(running(vite)).toBe(true)
    const next = await startInstance({ port: await freePort(), server: healthy, env: {}, parent })
    await next.stop()
    expect(existsSync(join(parent, folder)), 'swept while its build runs').toBe(true)
    process.kill(-build, 'SIGKILL')
    // Both: the sweep looks at the whole group, and its first process can end after vite.
    expect(await goneWithin(vite)).toBe(true)
    expect(await goneWithin(build)).toBe(true)
    const after = await startInstance({ port: await freePort(), server: healthy, env: {}, parent })
    await after.stop()
    expect(existsSync(join(parent, folder))).toBe(false)
  }, 30_000)

  test.each([
    ['throws', `throw new Error('a fake error')`],
    ['calls process.exit', 'process.exit(3)'],
  ])(
    'a script that %s once its instance runs takes the server and the folder with it',
    async (_, ending) => {
      const { parent, healthy, process: script } = setUp()
      const started = script(`
      const instance = await startInstance({ port: await freePort(), server: ${quoted(healthy)}, env: {}, parent: ${quoted(parent)} })
      console.log(JSON.stringify({ pid: instance.pid, dir: instance.dir }))
      setTimeout(() => { ${ending} }, 100)
    `)
      const { pid, dir } = JSON.parse(await started.printed(/^\{.*\}$/m))
      expect(await started.exited).not.toBe(0)
      expect(await goneWithin(pid)).toBe(true)
      expect(existsSync(dir)).toBe(false)
    },
    30_000,
  )
})

describe('the script', () => {
  /** run(args) in a process of its own, with fakes for the build, the server, the seeding and the link (code). */
  function script(
    { process: start, parent }: ReturnType<typeof setUp>,
    args: string[],
    parts: { build: string; server: string; seed?: string; loginLink?: string },
    env?: NodeJS.ProcessEnv,
  ) {
    return start(
      `process.exitCode = await run(${quoted(args)}, {
        buildCommand: [process.execPath, ${quoted(parts.build)}],
        server: ${quoted(parts.server)},
        parent: ${quoted(parent)},
        seed: ${parts.seed ?? 'undefined'},
        loginLink: ${parts.loginLink ?? `async () => 'http://localhost:1/login/link?token=made-up'`},
      })`,
      env,
    )
  }

  /** The record of the one instance in parent, once it has its server. */
  const record = (parent: string) =>
    until(() => {
      const [name] = readdirSync(parent)
      try {
        const found = JSON.parse(readFileSync(join(parent, name, 'instance.json'), 'utf8'))
        return found.server ? (found as { server: number }) : undefined
      } catch {
        return undefined
      }
    })

  test('ready: the address, how to sign in, a look into the temporary folder; stopped, exit 0 and nothing left', async () => {
    const made = setUp()
    const { parent, healthy, builds } = made
    const started = script(made, ['--seed'], { build: builds.quick, server: healthy, seed: `async () => '2026-12-21'` })
    const url = (await started.printed(/^Ready: \S+/m)).slice('Ready: '.length)
    const shot = join(tmpdir(), `pumpernickel-shot-${new URL(url).port}.png`)
    expect(started.output()).toContain(`  Look:     node scripts/shot.ts '${url}/training?date=2026-12-21' '${shot}'\n`)
    expect(started.output()).toContain('or once, within 15 minutes: http://localhost:1/login/link?token=made-up')
    const { server } = await record(parent)
    process.kill(started.pid, 'SIGTERM')
    expect(await started.exited).toBe(0)
    expect(started.output()).toContain('Stopped; the data folder is gone.')
    expect(running(server)).toBe(false)
    expect(readdirSync(parent)).toEqual([])
  }, 30_000)

  test('stopped while seeding: it says so in a Failed line, exits 1, and leaves nothing behind', async () => {
    const made = setUp()
    const { parent, healthy, builds } = made
    const seed = `async () => { console.log('Seeding'); await new Promise(() => {}) }`
    const started = script(made, ['--seed'], { build: builds.quick, server: healthy, seed })
    await started.printed(/^Seeding$/m)
    const { server } = await record(parent)
    process.kill(started.pid, 'SIGTERM')
    expect(await started.exited).toBe(1)
    expect(started.output()).toMatch(/^Failed: stopped \(SIGTERM\) before the server was ready\.$/m)
    expect(started.output()).not.toContain('Ready:')
    expect(await goneWithin(server)).toBe(true)
    expect(readdirSync(parent)).toEqual([])
  }, 30_000)

  test("stopped while building: the build's processes end too, and nothing is left", async () => {
    const made = setUp()
    const { parent, healthy, builds, fakes } = made
    const pids = join(fakes, 'build-pids.json')
    const started = script(made, [], { build: builds.slow, server: healthy }, { BUILD_PIDS: pids })
    const [build, vite] = JSON.parse(await until(() => (existsSync(pids) ? readFileSync(pids, 'utf8') || undefined : undefined)))
    killAfterwards([build, vite])
    process.kill(started.pid, 'SIGTERM')
    expect(await started.exited).toBe(1)
    expect(started.output()).toMatch(/^Failed: stopped \(SIGTERM\) before the server was ready\.$/m)
    expect(await goneWithin(build)).toBe(true)
    expect(await goneWithin(vite)).toBe(true)
    expect(readdirSync(parent)).toEqual([])
  }, 30_000)

  test('a build that fails: its output in a Failed line, exit 1, nothing left', async () => {
    const made = setUp()
    const { parent, healthy, builds } = made
    const started = script(made, [], { build: builds.failing, server: healthy })
    expect(await started.exited).toBe(1)
    expect(started.output()).toMatch(/^Failed: The build failed \(exit code 3\):\nsrc\/main\.tsx: a fake error$/m)
    expect(readdirSync(parent)).toEqual([])
  }, 30_000)

  test('a server that ends before the sign-in link is made: a Failed line, not Ready, exit 1', async () => {
    const made = setUp()
    const { parent, brief, builds } = made
    const loginLink = `async () => { await new Promise((resolve) => setTimeout(resolve, 3_000)); return 'http://localhost:1/login/link?token=made-up' }`
    const started = script(made, [], { build: builds.quick, server: brief, loginLink })
    expect(await started.exited).toBe(1)
    expect(started.output()).toMatch(/^Failed: The server ended \(exit code 0\) before it/m)
    expect(started.output()).not.toContain('Ready:')
    expect(readdirSync(parent)).toEqual([])
  }, 30_000)

  test('options it has not: the problem in a Failed line, then the usage; exit 2', async () => {
    const errors: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((text: string) => void errors.push(text))
    onTestFinished(() => spy.mockRestore())
    expect(await run(['--port', 'x'])).toBe(2)
    expect(errors.join('\n')).toMatch(/^Failed: --port takes a port, 1 to 65535\.\nUsage: node scripts\/dev-instance\.ts/)
  })
})
