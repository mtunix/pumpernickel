// The food import run by the server: one at a time in a child process (a fake one here, the real one with the
// fixtures once), its state, failures, the record next to foods.db and GET/POST /api/foods/import.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import request from 'supertest'
import { setInstanceSetting } from '../settings/settings.ts'
import { withLocale } from '../settings/request-locale.ts'
import { foodCountry } from './countries.ts'
import { readMeta } from './database.ts'
import { fakeImports } from './fake-import.ts'
import { importFoods } from './import.ts'
import { createFoodImportRunner, progressOf, withoutHeapLimit, type FoodImportRunner, type RunnerOptions } from './import-runner.ts'
import { longTest, testApp } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const blsSample = join(fixtures, 'bls-sample.zip')
const offSample = join(fixtures, 'off-sample.csv.gz')
const germany = foodCountry('DE')
const france = foodCountry('FR')

let dir: string
let germanDb: string // a foods.db for DE from the fixtures, copied in place by a fake child that succeeds
beforeAll(async () => {
  germanDb = join(mkdtempSync(join(tmpdir(), 'import-runner-db-')), 'foods.db')
  await importFoods({ out: germanDb, bls: blsSample, off: offSample, minRows: { bls: 1, off: 1 }, log: () => {} })
})
// The runners of the test: stopped, and their children waited for, before their folder goes (on a busy machine the real
// child can outlast its test, and would write into a folder that is gone).
const runners: FoodImportRunner[] = []
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'import-runner-'))
})
afterEach(async () => {
  await Promise.all(runners.splice(0).map((runner) => runner.stop()))
  rmSync(dir, { recursive: true, force: true })
})

/** A runner on a fresh directory with a fake child; logs and notifications are collected. */
function setup(options: Partial<RunnerOptions> = {}) {
  const out = join(dir, 'foods.db')
  const fake = fakeImports()
  const logs: string[] = []
  const notes: { title: string; text: string }[] = []
  const runner = createFoodImportRunner({
    out,
    launch: fake.launch,
    log: (message) => logs.push(message),
    notify: (message) => notes.push(withLocale(options.locale?.() ?? 'en-GB', message)), // as each admin's language would
    ...options,
  })
  runners.push(runner)
  return { out, fake, runner, logs, notes, record: () => JSON.parse(readFileSync(`${out}.import.json`, 'utf8')) }
}

describe('progress', () => {
  test('the OFF numbers while reading, kept through the index; a new stage without numbers clears them', () => {
    expect(progressOf({ stage: 'off', bytes: 500, totalBytes: 2000, products: 40, kept: 7 })).toEqual({
      stage: 'off',
      bytes: 500,
      totalBytes: 2000,
      products: 40,
      kept: 7,
    })
    expect(progressOf({ stage: 'off', bytes: 500, totalBytes: null, products: 40, kept: 7 }).totalBytes).toBeUndefined()
    expect(progressOf({ stage: 'index' })).toEqual({ stage: 'index' })
    expect(progressOf({ stage: 'off' })).toEqual({ stage: 'off', bytes: undefined, totalBytes: undefined, products: undefined, kept: undefined })
  })

  test("the server's heap limit is not passed on to the child", () => {
    expect(withoutHeapLimit('--max-old-space-size=160')).toBe('')
    expect(withoutHeapLimit('--enable-source-maps --max-old-space-size=160 --trace-warnings')).toBe('--enable-source-maps --trace-warnings')
    expect(withoutHeapLimit(undefined)).toBe('')
  })
})

describe('runner', () => {
  test('idle → running with progress → idle; the new foods.db is the last success', () => {
    const { runner, fake, out, record, logs } = setup()
    expect(runner.status()).toEqual({ state: 'idle', mode: 'auto' })

    expect(runner.start('manual', germany)).toEqual({ started: true })
    expect(fake.last().job).toEqual({ out, country: 'DE', options: undefined })
    expect(runner.status()).toMatchObject({ state: 'running', trigger: 'manual', country: { code: 'DE', name: 'Germany' } })
    expect(record()).toEqual({ trigger: 'manual', country: 'DE', startedAt: runner.status().startedAt })

    fake.last().progress({ stage: 'bls' })
    expect(runner.status().stage).toBe('bls')
    fake.last().progress({ stage: 'off' })
    fake.last().progress({ stage: 'off', bytes: 300, totalBytes: 1200, products: 5000, kept: 120 })
    expect(runner.status()).toMatchObject({ state: 'running', stage: 'off', bytes: 300, totalBytes: 1200, products: 5000, kept: 120 })
    fake.last().progress({ stage: 'index' })
    expect(runner.status()).toMatchObject({ stage: 'index', kept: 120 })

    fake.last().succeed(germanDb)
    const status = runner.status()
    expect(status).toMatchObject({ state: 'idle', stage: 'done', trigger: 'manual' })
    expect(status.finishedAt).toBeDefined()
    expect(status.lastSuccessAt).toMatch(/^\d{4}-\d\d-\d\dT/) // imported_at of foods.db
    expect(record().error).toBeUndefined()
    expect(record().finishedAt).toBe(status.finishedAt)
    expect(logs.at(-1)).toMatch(/^food import: done in \d+ s, peak memory 90 MB$/)
  })

  test('one at a time', () => {
    const { runner, fake } = setup()
    runner.start('manual', germany)
    expect(runner.start('manual', germany)).toEqual({ started: false, reason: 'running' })
    expect(runner.start('schedule', germany)).toEqual({ started: false, reason: 'running' })
    expect(runner.start('country', germany)).toEqual({ started: false, reason: 'running' }) // the same country: it's on it
    expect(fake.children).toHaveLength(1)
    fake.last().succeed()
    expect(runner.start('manual', germany)).toEqual({ started: true })
    expect(fake.children).toHaveLength(2)
  })

  test('a failure: its message, the temporary files removed, the next import can start', () => {
    const { runner, fake, out, record, logs, notes } = setup()
    runner.start('manual', germany)
    writeFileSync(`${out}.new`, 'half a database')
    fake.last().fail('Only 12 off rows, the current foods.db has 90000 (--force to accept)')
    expect(runner.status()).toMatchObject({ state: 'failed', error: 'Only 12 off rows, the current foods.db has 90000 (--force to accept)' })
    expect(record().error).toBe(runner.status().error)
    expect(existsSync(`${out}.new`)).toBe(false)
    expect(logs.at(-1)).toBe('food import failed: Only 12 off rows, the current foods.db has 90000 (--force to accept)')
    expect(notes).toEqual([]) // started by hand: the card shows it
    expect(runner.start('manual', germany).started).toBe(true)
    expect(runner.status().state).toBe('running')
    expect(runner.status().error).toBeUndefined()
  })

  test('an automatic import that fails is sent to ntfy', async () => {
    const { runner, fake, notes } = setup()
    runner.start('schedule', germany)
    fake.last().fail('Download of https://… failed: HTTP 503')
    await vi.waitFor(() =>
      expect(notes).toEqual([{ title: 'Food import failed', text: 'Download of https://… failed: HTTP 503 It is tried again tomorrow night.' }]),
    )
    runner.start('first-start', germany)
    fake.last().crash(1)
    await vi.waitFor(() => expect(notes).toHaveLength(2))
    expect(notes[1].text).toMatch(/^The import ended with exit code 1\./)
  })

  test('a child killed by the system (out of memory) or that cannot start', () => {
    const { runner, fake } = setup()
    runner.start('manual', germany)
    fake.last().crash(null, 'SIGKILL')
    expect(runner.status().error).toBe('The import was stopped (SIGKILL, perhaps out of memory).')
    runner.start('manual', germany)
    fake.last().emit('error', new Error('spawn node ENOENT'))
    fake.last().crash(-2)
    expect(runner.status().error).toBe('The import could not be started: spawn node ENOENT')
  })

  test('a hanging import is stopped after the time limit', () => {
    vi.useFakeTimers()
    try {
      const { runner, fake } = setup({ timeoutMs: 60_000 })
      runner.start('manual', germany)
      vi.advanceTimersByTime(59_000)
      expect(fake.last().killedWith).toBeNull()
      vi.advanceTimersByTime(1000)
      expect(fake.last().killedWith).toBe('SIGKILL')
      fake.last().crash(null, 'SIGKILL')
      expect(runner.status()).toMatchObject({ state: 'failed', error: 'Stopped: no result after 1 minutes.' })
    } finally {
      vi.useRealTimers()
    }
  })

  test('a country change while importing another country stops that one and starts the new one', async () => {
    const { runner, fake, notes } = setup()
    runner.start('first-start', germany)
    expect(runner.start('country', france)).toEqual({ started: true })
    expect(fake.children[0].killedWith).toBe('SIGTERM')
    await vi.waitFor(() => expect(fake.children).toHaveLength(2))
    expect(fake.last().job.country).toBe('FR')
    expect(runner.status()).toMatchObject({ state: 'running', trigger: 'country', country: { code: 'FR', name: 'France' } })
    expect(notes).toEqual([]) // stopped on purpose, not a failure
  })

  test('changed back while the stopped import still ends: the newest country is imported, once', async () => {
    const { runner, fake } = setup()
    runner.start('manual', germany)
    expect(runner.start('country', france)).toEqual({ started: true })
    expect(runner.start('country', germany)).toEqual({ started: true }) // before the stopped child has ended
    expect(runner.start('country', germany)).toEqual({ started: false, reason: 'running' }) // the same again: on it
    await vi.waitFor(() => expect(fake.children).toHaveLength(2))
    expect(fake.children.map((child) => child.job.country)).toEqual(['DE', 'DE'])
    expect(runner.status()).toMatchObject({ state: 'running', country: { code: 'DE' } })
  })

  test('stop(): stops the running import, and keeps its promise until the process has exited; nothing follows it', async () => {
    const { runner, fake } = setup()
    await runner.stop() // none running: at once
    runner.start('manual', germany)
    const child = fake.last()
    child.kill = (signal) => ((child.killedWith = signal ?? 'SIGTERM'), true) // a process that takes its time to exit
    runner.start('country', france) // would follow it
    let stopped = false
    const stopping = runner.stop().then(() => (stopped = true))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect([child.killedWith, stopped]).toEqual(['SIGTERM', false])
    child.crash(null, 'SIGTERM')
    await stopping
    expect(runner.status()).toMatchObject({ state: 'failed', country: { code: 'DE' } })
    expect(fake.children).toHaveLength(1)
  })

  test('its folder gone under a running import (as after a test that is over): the end is still taken in', () => {
    const { runner, fake, logs } = setup()
    runner.start('manual', germany)
    rmSync(dir, { recursive: true, force: true })
    fake.last().fail('Could not write foods.db.new')
    expect(runner.status()).toMatchObject({ state: 'failed', error: 'Could not write foods.db.new' })
    expect(logs.at(-1)).toBe('food import failed: Could not write foods.db.new')
  })

  test('leftovers that cannot be removed are logged, the failure is taken in', () => {
    const { out, runner, fake, logs } = setup()
    runner.start('manual', germany)
    mkdirSync(`${out}.new`) // a folder, which rmSync refuses to remove as a file
    fake.last().fail('Could not write foods.db.new')
    expect(runner.status()).toMatchObject({ state: 'failed', error: 'Could not write foods.db.new' })
    expect(logs.at(-2)).toMatch(/^food import: could not remove its temporary files: /)
    expect(logs.at(-1)).toBe('food import failed: Could not write foods.db.new')
  })

  test('FOOD_IMPORT=off: never starts', () => {
    const { runner, fake } = setup({ mode: 'off' })
    expect(runner.start('manual', germany)).toEqual({ started: false, reason: 'off' })
    expect(fake.children).toHaveLength(0)
    expect(runner.status()).toEqual({ state: 'idle', mode: 'off' })
  })
})

describe('after a restart', () => {
  test('an import the server did not see end counts as failed, its leftovers go; it never blocks the next', () => {
    const out = join(dir, 'foods.db')
    writeFileSync(`${out}.import.json`, JSON.stringify({ trigger: 'schedule', country: 'DE', startedAt: '2026-12-02T03:05:00.000Z' }))
    writeFileSync(`${out}.new`, 'half a database')
    writeFileSync(`${out}.bls-sheet`, 'unpacked sheet')
    writeFileSync(`${out}.usda-download-1`, 'half a zip')
    const { runner, record } = setup()
    expect(runner.status()).toMatchObject({
      state: 'failed',
      trigger: 'schedule',
      startedAt: '2026-12-02T03:05:00.000Z',
      error: 'Interrupted: the server stopped during the import.',
    })
    expect(existsSync(`${out}.new`)).toBe(false)
    expect(existsSync(`${out}.bls-sheet`)).toBe(false)
    expect(existsSync(`${out}.usda-download-1`)).toBe(false)
    expect(record().error).toBe('Interrupted: the server stopped during the import.')
    expect(runner.start('manual', germany).started).toBe(true)
  })

  test('the last failure is still shown; a success is not a failure', () => {
    const out = join(dir, 'foods.db')
    const last = { trigger: 'country', country: 'FR', startedAt: '2026-12-10T10:00:00.000Z', finishedAt: '2026-12-10T10:01:00.000Z' }
    writeFileSync(`${out}.import.json`, JSON.stringify({ ...last, error: 'Download of x failed: HTTP 404' }))
    expect(setup().runner.status()).toMatchObject({ state: 'failed', error: 'Download of x failed: HTTP 404', country: { code: 'FR', name: 'France' } })
    writeFileSync(`${out}.import.json`, JSON.stringify(last))
    expect(setup().runner.status()).toEqual({ state: 'idle', mode: 'auto', ...last, country: { code: 'FR', name: 'France' } })
  })

  test('an unreadable record is ignored', () => {
    writeFileSync(join(dir, 'foods.db.import.json'), '{ half')
    expect(setup().runner.status()).toEqual({ state: 'idle', mode: 'auto' })
  })
})

// The real child's time, a long test's: 1.1 s at a load of 20, but it runs at nice 10, so a busy machine slows it most
// (37.6 s pinned to a core with 5 busy loops, 2026-12-23; about 56 s at a load of 60 on 8 cores).
const childTime = longTest(90_000)

test(
  'the real child builds foods.db from the fixtures in its own process',
  async () => {
    const out = join(dir, 'foods.db')
    const logs: string[] = []
    const runner = createFoodImportRunner({
      out,
      importOptions: { bls: blsSample, off: offSample, minRows: { bls: 1, off: 1 } },
      log: (message) => logs.push(message),
    })
    runners.push(runner)
    runner.start('manual', germany)
    await vi.waitFor(() => expect(runner.status().state).not.toBe('running'), { timeout: childTime, interval: 50 })
    expect(runner.status()).toMatchObject({ state: 'idle', stage: 'done' })
    const db = new DatabaseSync(out, { readOnly: true })
    expect(readMeta(db)).toMatchObject({ country: 'DE', bls_rows: '11', off_rows: '10' })
    db.close()
    expect(runner.status().lastSuccessAt).toBeDefined()
    expect(logs.at(-1)).toMatch(/^food import: done in \d+ s, peak memory \d+ MB$/)
  },
  childTime + 15_000,
)

describe('GET/POST /api/foods/import', () => {
  async function appWith(options: Partial<RunnerOptions> = {}) {
    const imports = setup(options)
    const { app, orm } = await testApp({ dbPath: imports.out, importRunner: imports.runner, fetch: async () => Response.error() })
    return { ...imports, orm, app }
  }

  test('starts one (202), 409 while it runs; the state as it goes', async () => {
    const { app, fake } = await appWith()
    await request(app).get('/api/foods/import').expect(200, { state: 'idle', mode: 'auto' })
    const started = await request(app).post('/api/foods/import').send({}).expect(202)
    expect(started.body).toMatchObject({ state: 'running', trigger: 'manual', country: { code: 'DE' } })
    const again = await request(app).post('/api/foods/import').send({}).expect(409)
    expect(again.body).toMatchObject({ error: 'A food import is running already.', state: 'running' })

    fake.last().progress({ stage: 'off', bytes: 10, totalBytes: 40, products: 100, kept: 3 })
    expect((await request(app).get('/api/foods/import')).body).toMatchObject({
      state: 'running',
      stage: 'off',
      bytes: 10,
      totalBytes: 40,
      products: 100,
      kept: 3,
    })
    fake.last().fail('Only 3 off rows (expected at least 100)')
    expect((await request(app).get('/api/foods/import')).body).toMatchObject({ state: 'failed', error: 'Only 3 off rows (expected at least 100)' })
  })

  test('after a country change: the stored food country, trigger country', async () => {
    const { app, orm, fake } = await appWith()
    await setInstanceSetting(orm.em.fork(), 'food_country', 'FR')
    await request(app).post('/api/foods/import').send({ trigger: 'country' }).expect(202)
    expect(fake.last().job.country).toBe('FR')
    expect((await request(app).get('/api/foods/import')).body).toMatchObject({ trigger: 'country', country: { code: 'FR', name: 'France' } })
  })

  test('off: 409 with what to do instead; without a runner it is off', async () => {
    const { app } = await appWith({ mode: 'off' })
    const refused = await request(app).post('/api/foods/import').send({}).expect(409)
    expect(refused.body.error).toBe('The food import is switched off in the app (FOOD_IMPORT=off); it is run on the server.')
    const plain = (await testApp()).app
    await request(plain).get('/api/foods/import').expect(200, { state: 'idle', mode: 'off' })
    await request(plain).post('/api/foods/import').send({}).expect(409)
  })

  test('/api/foods/status still answers while an import runs', async () => {
    const { app } = await appWith()
    await request(app).post('/api/foods/import').send({}).expect(202)
    expect((await request(app).get('/api/foods/status')).body).toMatchObject({ databaseMissing: true })
  })
})
