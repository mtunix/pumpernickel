// A first start that ends early (the page is closed, the power goes, a write fails), at every change of the browser's
// files it makes: the next one starts all the same. On SQLite's own way to the files (testing/fake-opfs.ts).
import { FakeOpfs } from './testing/fake-opfs.ts'
import { ask, startOn } from './testing/on-disk.ts'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

/** The app on files starts, keeps a change, and has it at the start after. */
async function works(files: FakeOpfs, at: string) {
  try {
    const running = await startOn(files)
    await ask(running.app, 'POST', '/api/groups', { name: 'Back' })
    await running.stop()
    const next = await startOn(files)
    expect(await ask(next.app, 'GET', '/api/groups')).toHaveLength(1)
    await next.stop()
  } catch (error) {
    throw new Error(`${at}: ${(error as Error).message}`, { cause: error })
  }
}

/** While the pool's files are made each change is tried; the migrations after that, a part of theirs (EVERY_WRITE=1: all). */
const isTried = (change: number) => !!process.env.EVERY_WRITE || change <= 60 || change % 25 === 0

test.each([
  ['the page is closed', false],
  ['the power goes', true],
])('%s during the very first start: the next one starts', { timeout: process.env.EVERY_WRITE ? 600_000 : 60_000 }, async (_name, powerCut) => {
  const disk = new FakeOpfs()
  disk.keepsFlushed = powerCut
  const left: [number, FakeOpfs][] = []
  disk.onChange = (count) => {
    if (isTried(count)) left.push([count, disk.copy({ powerCut })])
  }
  const running = await startOn(disk)
  disk.onChange = () => {}
  await running.stop()
  expect(left.length).toBeGreaterThan(40)
  for (const [count, files] of left) await works(files, `ended before change ${count}`)
})
