// The app in several tabs (tabs.ts): one has the database, the others ask it.
import { fakeBrowser } from './testing/fake-browser.ts'

const at = (tab: { state: () => { at: string } }, state: string) => vi.waitFor(() => expect(tab.state().at).toBe(state))
/** Whether a promise is still open after a while. */
const open = async (promise: Promise<unknown>) => (await Promise.race([promise, new Promise((resolve) => setTimeout(resolve, 40, 'open'))])) === 'open'
/** What a promise comes to; 'no answer' if that takes 3 s. */
const answer = <T>(promise: Promise<T>) => Promise.race([promise, new Promise<string>((resolve) => setTimeout(resolve, 3000, 'no answer'))])

test('one tab has the database, the others are answered through it', async () => {
  const { openTab, database } = fakeBrowser()
  const [first, second, third] = [openTab(), openTab(), openTab()]
  expect(await Promise.all([first.ask('a'), second.ask('b'), third.ask('c')])).toEqual(['a', 'b', 'c'])
  expect(JSON.parse((await third.ask())!).sort()).toEqual(['a', 'b', 'c'])
  expect([first, second, third].map((tab) => tab.state().at)).toEqual(['ready', 'ready', 'ready'])
  expect(database.most).toBe(1)
})

test('a tab that waits for another to open the database hears how far that is', async () => {
  const { openTab } = fakeBrowser()
  openTab()
  const second = openTab()
  await at(second, 'ready')
  expect(second.states).toContainEqual({ at: 'starting', step: 'opening' })
})

test('the tab that has it closes: the next one takes over, and what was asked meanwhile is done once', async () => {
  const { openTab, database } = fakeBrowser()
  const [first, second, third] = [openTab(), openTab(), openTab()]
  await second.ask('before')
  database.hold = new Promise(() => {}) // the worker is busy, and never gets to these
  const asked = [second.ask('b'), third.ask('c'), second.ask('d')]
  expect(await open(Promise.race(asked))).toBe(true)
  first.close()
  database.hold = undefined
  expect(await Promise.all([...asked, third.ask('e')])).toEqual(['b', 'c', 'd', 'e'])
  expect([...database.made].sort()).toEqual(['b', 'before', 'c', 'd', 'e'])
  expect(database.most).toBe(1)
})

test('changes of one tab are made in the order it asked for them, also over a hand-over', async () => {
  const { openTab, database } = fakeBrowser()
  const first = openTab()
  const second = openTab()
  await at(second, 'ready')
  const names = Array.from({ length: 30 }, (_, i) => `n${String(i).padStart(2, '0')}`)
  setTimeout(first.close, 12)
  const asked: Promise<unknown>[] = []
  // (One after the other: timers set for 1, 2, 3 … ms can go off in another order on a busy machine.)
  for (const name of names) {
    asked.push(second.ask(name))
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  await Promise.all(asked)
  expect(database.made).toEqual(names)
})

test('left and shown again as it was: it lets go of the database, and has its answers after coming back', async () => {
  const { openTab, database } = fakeBrowser()
  const first = openTab()
  const second = openTab()
  await first.ask('a')
  void first.leave()
  expect(await second.ask('b')).toBe('b')
  const later = first.ask('c') // (asked in the moment it went)
  first.comeBack()
  expect(await later).toBe('c')
  void second.leave()
  expect(await first.ask('d')).toBe('d')
  expect(database.made).toEqual(['a', 'b', 'c', 'd'])
  expect(database.most).toBe(1)
})

test('a tab that has it and is asleep is named, and once it wakes up everything is answered', async () => {
  const { openTab } = fakeBrowser()
  const first = openTab()
  const second = openTab()
  await second.ask('a')
  const wakeUp = first.sleep()
  const asked = second.ask('b')
  await at(second, 'silent')
  wakeUp()
  expect(await asked).toBe('b')
  await at(second, 'ready')
})

test('a hidden tab whose worker the browser stopped gives the database up, and is answered by the next one', async () => {
  const { openTab, database } = fakeBrowser()
  const first = openTab()
  const second = openTab()
  await second.ask('a')
  first.hide()
  const goOn = first.stopWorker()
  const asked = [second.ask('b'), first.ask('c'), second.ask('d')]
  expect(await answer(Promise.all(asked))).toEqual(['b', 'c', 'd'])
  expect([...database.made].sort()).toEqual(['a', 'b', 'c', 'd'])
  expect(database.most).toBe(1)
  // In front again, it has its turn when the other one is stopped.
  goOn()
  first.hide(false)
  second.hide()
  second.stopWorker()
  expect(await answer(first.ask('e'))).toBe('e')
  expect(database.most).toBe(1)
})

test('a stopped worker of a tab in sight is not taken from it: the tab is named, until the worker goes on', async () => {
  const { openTab, database } = fakeBrowser()
  const first = openTab()
  const second = openTab()
  await second.ask('a')
  const goOn = first.stopWorker()
  const asked = second.ask('b')
  await at(second, 'silent')
  goOn()
  expect(await asked).toBe('b')
  expect(first.states.filter(({ at }) => at === 'ready')).toHaveLength(1)
  expect(database.most).toBe(1)
})

test.each([false, true])('a long call is no silence, and takes the database from nobody (hidden: %s)', async (hidden) => {
  const { openTab, database } = fakeBrowser()
  const first = openTab()
  first.hide(hidden)
  const second = openTab()
  await at(second, 'ready')
  let go!: () => void
  database.hold = new Promise((resolve) => (go = resolve))
  const asked = second.ask('a')
  await new Promise((resolve) => setTimeout(resolve, 150))
  expect(second.states.map(({ at }) => at)).not.toContain('silent')
  go()
  expect(await asked).toBe('a')
  expect(first.states.filter(({ at }) => at === 'ready')).toHaveLength(1)
})

test('where the database cannot be opened, the tab says why, and the next one tries for itself', async () => {
  const { openTab } = fakeBrowser()
  const first = openTab({ problem: 'other' })
  const asked = first.ask('a')
  const second = openTab()
  await at(first, 'cannotStart')
  expect(first.state()).toMatchObject({ problem: 'other' })
  expect(await second.ask('b')).toBe('b')
  expect(await open(asked)).toBe(true) // (not refused: it is noted, and sent by the next start)
})

test('without locks a tab opens the database by itself', async () => {
  const { openTab } = fakeBrowser()
  expect(await openTab({ locks: undefined }).ask('a')).toBe('a')
  const refused = { request: () => Promise.reject(new DOMException('No.', 'SecurityError')) } as unknown as LockManager
  expect(await openTab({ locks: refused }).ask('b')).toBe('b')
})

describe('two builds of the app at once', () => {
  test('a newer tab gets the database from the older one, which asks to be loaded anew', async () => {
    const { openTab, database } = fakeBrowser()
    const older = openTab({ build: 1 })
    await older.ask('a')
    const newer = openTab({ build: 2 })
    expect(await newer.ask('b')).toBe('b')
    expect(older.state()).toEqual({ at: 'outdated' })
    expect(newer.states.map(({ at }) => at)).not.toContain('outdated')
    expect(await open(older.ask('c'))).toBe(true)
    expect(database.made).toEqual(['a', 'b'])
    expect(database.most).toBe(1)
  })

  test('a newer tab gets the database also from an older, hidden one whose worker the browser stopped', async () => {
    const { openTab, database } = fakeBrowser()
    const older = openTab({ build: 1 })
    await older.ask('a')
    older.hide()
    older.stopWorker()
    expect(await answer(openTab({ build: 2 }).ask('b'))).toBe('b')
    expect(older.state()).toEqual({ at: 'outdated' })
    expect(database.most).toBe(1)
  })

  test('an older tab opened beside a newer one gets no answer from it, and never the database', async () => {
    const { openTab, database } = fakeBrowser()
    const newer = openTab({ build: 2 })
    await newer.ask('a')
    const older = openTab({ build: 1 })
    const asked = older.ask('b')
    await at(older, 'outdated')
    newer.close()
    expect(await open(asked)).toBe(true)
    expect(database.made).toEqual(['a'])
    expect(await openTab({ build: 2 }).ask('c')).toBe('c')
  })
})
