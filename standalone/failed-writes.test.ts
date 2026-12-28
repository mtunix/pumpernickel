// A change whose writes fail, one of them or all from there on (no room left), at every single write there is: the app
// says so truly, goes on answering, and lets go of the database (transaction.ts), on SQLite's own way to the browser's
// files over files in memory (testing/fake-opfs.ts).
import { FakeOpfs } from './testing/fake-opfs.ts'
import { ask, inTime, startOn } from './testing/on-disk.ts'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

type Running = Awaited<ReturnType<typeof startOn>>
type Change = { method: string; url: string; body: unknown; count: (running: Running) => number }
const rows = (table: string) => (running: Running) => Number(running.db.selectValue(`SELECT count(*) FROM ${table}`))

const changes: [string, Change][] = [
  [
    'a food in the diary',
    {
      method: 'POST',
      url: '/api/days/2026-12-02/diary',
      body: { meal: 'lunch', quick: { name: 'Soup', nutrients: { kcal: 300 } } },
      count: rows('diary_entries'),
    },
  ],
  ['a weigh-in', { method: 'PUT', url: '/api/weights/2026-12-02', body: { kg: 80 }, count: rows('weights') }],
  ['a set', { method: 'PUT', url: '/api/days/2026-12-02/exercises/1', body: { setsDone: 2 }, count: rows('set_logs') }],
  [
    'a recipe, several rows',
    {
      method: 'POST',
      url: '/api/recipes',
      body: { name: 'Porridge', servings: 2, ingredients: Array.from({ length: 30 }, () => ({ foodId: 1, amount: 80 })) },
      count: rows('foods'),
    },
  ],
]

const send = (running: Running, { method, url, body }: Change, key: string) =>
  running.app.answer({
    method,
    url,
    headers: { 'content-type': 'application/json', 'accept-language': 'en-GB', 'idempotency-key': key },
    body: JSON.stringify(body),
  })

/** The files of an app with an exercise and a food, after a start of its own. */
async function begun() {
  const disk = new FakeOpfs()
  const running = await startOn(disk)
  const { id: group } = await ask(running.app, 'POST', '/api/groups', { name: 'Back' })
  await ask(running.app, 'POST', '/api/exercises', { name: 'Rows', groupIds: [group] })
  await ask(running.app, 'POST', '/api/your-foods', { name: 'Oats', unit: 'g', nutrients: { kcal: 370 } })
  await running.stop()
  return disk
}

/** The commit's writes, the last ones, are each tried, and of those before it every third (EVERY_WRITE=1: all). */
const isTried = (write: number, all: number) => !!process.env.EVERY_WRITE || write > all - 12 || write % 3 === 0

const noRoom = () => Object.assign(new Error('No room left'), { name: 'QuotaExceededError' })

describe.each([
  ['one write fails', false],
  ['that write and every later one fail', true],
])('%s', { timeout: 60_000 }, (_name, forGood) => {
  test.each(changes)('%s: it is made or not as the answer says, and the app goes on', async (_change, change) => {
    // (In time: requests that wait for ever, in the test before, would keep it waiting too.)
    const disk = await inTime(begun(), 'a start', 10_000)
    const whole = await startOn(disk.copy())
    const counted = disk.copy()
    const counting = await startOn(counted)
    counted.changes = 0
    expect((await send(counting, change, 'k')).status).toBeLessThan(300)
    const all = counted.changes
    await counting.stop()
    const before = change.count(whole)
    await whole.stop()

    const said = new Set<number>()
    for (let failing = 1; failing <= all; failing++) {
      if (!isTried(failing, all)) continue
      const at = `write ${failing} of ${all}`
      const files = disk.copy()
      const running = await startOn(files)
      files.changes = 0
      files.onChange = (count) => {
        if (count === failing || (forGood && count > failing)) throw noRoom()
      }
      const { status } = await inTime(send(running, change, 'k'), at)
      said.add(status)
      const made = status < 300 ? 1 : 0
      // The next requests are answered. (What was begun can't be undone, and so nothing read, until a write works again.)
      const read = await inTime(running.app.answer({ method: 'GET', url: '/api/groups', headers: {} }), `${at}, a read after it`)
      expect(forGood ? [200, 500] : [200]).toContain(read.status)
      if (read.status === 500) expect(read.body).not.toContain('not saved')
      const other = { ...change, url: '/api/groups', method: 'POST', body: { name: 'Other' } }
      expect((await inTime(send(running, other, 'other'), `${at}, a change after it`)).status).toBe(forGood ? 500 : 201)

      files.onChange = () => {}
      expect(change.count(running) - before, at).toBe(made)
      const left = files.copy()
      expect((await inTime(send(running, change, 'k'), `${at}, sent again`)).status, at).toBeLessThan(300)
      expect(change.count(running) - before, `${at}, sent again`).toBe(1)
      expect(running.db.selectValue('PRAGMA integrity_check')).toBe('ok')
      await inTime(running.stop(), `${at}, close`)

      const next = await startOn(left)
      expect(change.count(next) - before, `${at}, at the next start`).toBe(made)
      await next.stop()
    }
    expect(said).toContain(500)
  })
})
