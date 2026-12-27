// When the server starts the food import by itself: FOOD_IMPORT, 30 s after the start without a usable foods.db,
// and in the night window once the last import is 30 days old. Tests run with TZ=Europe/Berlin (vite.config.ts).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foodCountry, type FoodCountry } from './countries.ts'
import { fakeImports } from './fake-import.ts'
import { createFoodImportRunner, type FoodsDbInfo, type ImportMode } from './import-runner.ts'
import { foodImportMode, importReason, startFoodImportSchedule } from './import-schedule.ts'

const germany = foodCountry('DE')
const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute) // December 2026
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000).toISOString()

let dir: string
const stops: (() => void)[] = []
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'import-schedule-'))
  vi.useFakeTimers()
})
afterEach(() => {
  stops.splice(0).forEach((stop) => stop())
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})

/** A schedule over a runner with a fake child; database is what foods.db holds (null: none). */
function setup(options: { mode?: ImportMode; database?: FoodsDbInfo | null; country?: string; readCountry?: () => Promise<FoodCountry> } = {}) {
  const fake = fakeImports()
  let database = options.database ?? null
  const runner = createFoodImportRunner({ out: join(dir, 'foods.db'), launch: fake.launch, database: () => database, log: () => {} })
  const stop = startFoodImportSchedule(runner, { mode: options.mode ?? 'auto', country: options.readCountry ?? (() => foodCountry(options.country ?? 'DE')) })
  stops.push(stop)
  return {
    fake,
    runner,
    stop,
    setDatabase: (info: FoodsDbInfo | null) => {
      database = info
    },
  }
}

describe('FOOD_IMPORT', () => {
  test('auto by default; manual and off in any case; anything else stops the start', () => {
    expect(foodImportMode(undefined)).toBe('auto')
    expect(foodImportMode('')).toBe('auto')
    expect(foodImportMode(' Manual ')).toBe('manual')
    expect(foodImportMode('OFF')).toBe('off')
    expect(() => foodImportMode('monthly')).toThrow('Unknown FOOD_IMPORT "monthly". Use auto, manual or off.')
  })
})

test('why an import is due: none, another country, 30 days old', () => {
  const now = local(16, 12)
  const at = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60_000).toISOString()
  expect(importReason(null, germany, now)).toBe('missing')
  expect(importReason({ country: 'FR', importedAt: at(1) }, germany, now)).toBe('country')
  expect(importReason({ country: 'DE', importedAt: at(29.9) }, germany, now)).toBeNull()
  expect(importReason({ country: 'DE', importedAt: at(30) }, germany, now)).toBe('old')
  expect(importReason({ country: 'DE', importedAt: null }, germany, now)).toBe('old')
})

describe('first start', () => {
  test('without foods.db: 30 s after the server starts', () => {
    vi.setSystemTime(local(16, 12))
    const { fake, runner } = setup()
    vi.advanceTimersByTime(29_000)
    expect(fake.children).toHaveLength(0)
    vi.advanceTimersByTime(1000)
    expect(fake.children).toHaveLength(1)
    expect(runner.status()).toMatchObject({ state: 'running', trigger: 'first-start', country: { code: 'DE' } })
  })

  test('with a foods.db for another country than the food country', () => {
    vi.setSystemTime(local(16, 12))
    const { fake } = setup({ database: { country: 'DE', importedAt: daysAgo(2) }, country: 'AT' })
    vi.advanceTimersByTime(30_000)
    expect(fake.last().job.country).toBe('AT')
  })

  test('not with a foods.db that fits, even an old one (that waits for the night)', () => {
    vi.setSystemTime(local(16, 12))
    const { fake } = setup({ database: { country: 'DE', importedAt: daysAgo(45) } })
    vi.advanceTimersByTime(30_000)
    expect(fake.children).toHaveLength(0)
  })

  test('not again within a day of a failed import (a restarting container); the night tries again', () => {
    vi.setSystemTime(local(16, 12))
    writeFileSync(
      join(dir, 'foods.db.import.json'),
      JSON.stringify({
        trigger: 'first-start',
        country: 'DE',
        startedAt: local(16, 11).toISOString(),
        finishedAt: local(16, 11, 2).toISOString(),
        error: 'HTTP 503',
      }),
    )
    const { fake, runner } = setup()
    vi.advanceTimersByTime(30_000)
    expect(fake.children).toHaveLength(0)
    expect(runner.status().state).toBe('failed')
    vi.advanceTimersByTime(17 * 60 * 60_000) // 05:00 the next day: the 04:xx check has started it
    expect(fake.children).toHaveLength(1)
    expect(runner.status().trigger).toBe('schedule')
  })
})

describe('schedule', () => {
  test('a 30-day-old foods.db is rebuilt in the 04:00–05:00 window, not before', () => {
    vi.setSystemTime(local(16, 1, 20))
    const { fake, runner } = setup({ database: { country: 'DE', importedAt: daysAgo(30) } })
    vi.advanceTimersByTime(2 * 60 * 60_000) // checks at 02:20 and 03:20
    expect(fake.children).toHaveLength(0)
    vi.advanceTimersByTime(60 * 60_000) // 04:20
    expect(fake.children).toHaveLength(1)
    expect(runner.status()).toMatchObject({ state: 'running', trigger: 'schedule' })
  })

  test('nothing while the last import is under 30 days old', () => {
    vi.setSystemTime(local(16, 0, 10))
    const { fake } = setup({ database: { country: 'DE', importedAt: daysAgo(10) } })
    vi.advanceTimersByTime(3 * 24 * 60 * 60_000)
    expect(fake.children).toHaveLength(0)
  })

  test('a failure is tried again the next night, once a night', () => {
    vi.setSystemTime(local(16, 3, 50))
    const { fake, runner, setDatabase } = setup({ database: { country: 'DE', importedAt: daysAgo(31) } })
    vi.advanceTimersByTime(60 * 60_000) // 04:50
    expect(fake.children).toHaveLength(1)
    fake.last().fail('Download of https://… failed: HTTP 503')
    vi.advanceTimersByTime(23 * 60 * 60_000) // every hour to 03:50 the next day
    expect(fake.children).toHaveLength(1)
    vi.advanceTimersByTime(60 * 60_000) // 04:50
    expect(fake.children).toHaveLength(2)
    expect(runner.status().state).toBe('running')
    setDatabase({ country: 'DE', importedAt: new Date().toISOString() })
    fake.last().succeed()
    vi.advanceTimersByTime(24 * 60 * 60_000)
    expect(fake.children).toHaveLength(2)
  })

  test('a food country that could not be read (the database away for a moment) is logged, and read again an hour later', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => logged.mockRestore())
    vi.setSystemTime(local(16, 3, 10))
    let away = true
    const readCountry = async () => {
      if (away) throw new Error('connect ECONNREFUSED')
      return germany
    }
    const { fake } = setup({ database: { country: 'DE', importedAt: daysAgo(31) }, readCountry })
    await vi.advanceTimersByTimeAsync(30_000) // the check after the start
    expect(logged.mock.calls).toEqual([['food import: the check for a due import failed:', new Error('connect ECONNREFUSED')]])
    away = false
    await vi.advanceTimersByTimeAsync(60 * 60_000) // 04:10
    expect(fake.children).toHaveLength(1)
  })

  test('manual and off: never by itself', () => {
    vi.setSystemTime(local(16, 3, 30))
    for (const mode of ['manual', 'off'] as const) {
      const { fake } = setup({ mode })
      vi.advanceTimersByTime(3 * 24 * 60 * 60_000)
      expect(fake.children).toHaveLength(0)
    }
  })

  test('the timers are cleared by the returned function', () => {
    vi.setSystemTime(local(16, 12))
    const { stop } = setup()
    expect(vi.getTimerCount()).toBe(2)
    stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})
