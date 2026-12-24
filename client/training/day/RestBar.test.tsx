// The rest bar's clock: its end, a page that slept, a clock moved back. When a rest starts: rest.test.ts, and on the
// page TrainingPage.test.tsx.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { RestBar } from './RestBar.tsx'
import { getRest, setRest, useRest } from '../rest-state.ts'
import { personalKey, setActivePerson, type Me } from '../../common/person.ts'

const beep = vi.fn()
const vibrate = vi.fn()

function Bar({ sound = false }: { sound?: boolean }) {
  const rest = useRest()
  return rest && <RestBar rest={rest} sound={sound} beeper={{ unlock() {}, beep }} tapped={{ current: null }} />
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime('2026-11-02T18:00:00Z')
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  setRest({ exerciseId: 1, date: '2026-11-02', startedAt: Date.now(), seconds: 60, usual: 60 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  Reflect.deleteProperty(navigator, 'vibrate')
})

const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const shown = () => screen.queryByRole('timer')?.textContent

test('counts down, vibrates once at the end without a sound, says so and goes', () => {
  render(<Bar />)
  expect(shown()).toBe('Rest 1:00')
  pass(18_000)
  expect(shown()).toBe('Rest 42 s')
  expect(vibrate).not.toHaveBeenCalled()
  pass(43_000)
  expect(shown()).toBe('Rest over')
  expect(vibrate).toHaveBeenCalledOnce()
  pass(10_000)
  expect(shown()).toBeUndefined()
  expect(getRest()).toBeNull()
  expect(beep).not.toHaveBeenCalled()
})

test('with sound: a beep in each of the last 3 seconds and one at the end', () => {
  render(<Bar sound />)
  pass(56_000)
  expect(beep).not.toHaveBeenCalled()
  pass(5_000)
  expect(beep.mock.calls.map(([frequency]) => frequency)).toEqual([880, 880, 880, 1320])
})

test('+30 s makes it longer, also just after the end; Skip ends it', () => {
  render(<Bar />)
  fireEvent.click(screen.getByRole('button', { name: '+30 s' }))
  expect(shown()).toBe('Rest 1:30')
  pass(92_000)
  expect(shown()).toBe('Rest over')
  fireEvent.click(screen.getByRole('button', { name: '+30 s' }))
  expect(shown()).toBe('Rest 28 s')
  fireEvent.click(screen.getByRole('button', { name: 'Skip rest' }))
  expect(getRest()).toBeNull()
})

test('a phone locked past the end wakes up without a late signal', () => {
  render(<Bar />)
  pass(5_000)
  vi.setSystemTime('2026-11-02T18:05:00Z') // no timer ran meanwhile
  pass(200)
  expect(shown()).toBeUndefined()
  expect(vibrate).not.toHaveBeenCalled()
})

test('a rest that ended while the page was closed goes without a signal', () => {
  vi.setSystemTime('2026-11-02T18:01:03Z')
  render(<Bar />)
  expect(shown()).toBeUndefined()
  expect(vibrate).not.toHaveBeenCalled()
})

test('a clock moved back by an hour: the rest starts over from there instead of standing still', () => {
  render(<Bar />)
  pass(20_000)
  vi.setSystemTime('2026-11-02T17:00:00Z')
  pass(200)
  expect(shown()).toBe('Rest 1:00')
  pass(30_000)
  expect(shown()).toBe('Rest 30 s')
})

test('the screen stays on while the bar shows', async () => {
  const release = vi.fn(async () => {})
  const request = vi.fn(async () => ({ release }))
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
  onTestFinished(() => void Reflect.deleteProperty(navigator, 'wakeLock'))
  render(<Bar />)
  await act(async () => {})
  expect(request).toHaveBeenCalledExactlyOnceWith('screen')
  expect(release).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Skip rest' }))
  expect(release).toHaveBeenCalledOnce()
})

describe('two tabs', () => {
  const key = personalKey('ann', 'rest')
  const inTheOtherTab = (rest: object | null) => (rest ? localStorage.setItem(key, JSON.stringify(rest)) : localStorage.removeItem(key))
  const heard = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key })))
  beforeEach(() => {
    setActivePerson({ id: 'ann', username: 'ann' } as Me)
    setRest({ exerciseId: 1, date: '2026-11-02', startedAt: Date.now(), seconds: 60, usual: 60 })
  })

  test("the end of this tab's rest leaves the newer one the other tab started", () => {
    render(<Bar />)
    pass(50_000)
    const newer = { exerciseId: 2, date: '2026-11-02', startedAt: Date.now(), seconds: 90, usual: 90 }
    inTheOtherTab(newer)
    vi.setSystemTime(Date.now() + 25_000) // this one slept past its own rest's end, and ticks before it hears of the newer
    pass(200)
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(newer)
    heard()
    pass(200)
    expect(shown()).toBe('Rest 1:05')
  })

  test('+30 s and Skip in one reach the other', () => {
    render(<Bar />)
    inTheOtherTab({ ...getRest()!, seconds: 90 })
    heard()
    expect(shown()).toBe('Rest 1:30')
    inTheOtherTab(null)
    heard()
    expect(shown()).toBeUndefined()
  })
})
