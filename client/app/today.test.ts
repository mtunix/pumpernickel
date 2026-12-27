import { onReturn } from './today.ts'

const minutes = (n: number) => n * 60_000
/** Back in front on 5 November; the page was opened on the 4th. */
const back = { shown: '2026-11-04', now: '2026-11-05', awayMs: minutes(8 * 60), typing: false }

describe('back in front after midnight', () => {
  test('away an hour or longer: the new day', () => {
    expect(onReturn(back)).toBeUndefined()
    expect(onReturn({ ...back, awayMs: minutes(60) })).toBeUndefined()
  })

  test('away less than an hour: the page stays on its day, which is yesterday now', () => {
    expect(onReturn({ ...back, awayMs: minutes(59) })).toBe('2026-11-04')
  })

  test('with something typed and not sent yet it stays however long it took', () => {
    expect(onReturn({ ...back, typing: true })).toBe('2026-11-04')
  })

  test('a day chosen before stays', () => {
    expect(onReturn({ ...back, chosen: '2026-11-01' })).toBe('2026-11-01')
    expect(onReturn({ ...back, chosen: '2026-11-05' })).toBeUndefined() // (tomorrow, looked at yesterday)
  })
})

test('back in front on the same day changes nothing', () => {
  expect(onReturn({ ...back, now: '2026-11-04' })).toBeUndefined()
  expect(onReturn({ ...back, now: '2026-11-04', chosen: '2026-11-01' })).toBe('2026-11-01')
})
