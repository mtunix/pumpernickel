import { onReturn } from './today.ts'

const minutes = (n: number) => n * 60_000
/** Back in front on 5 November; the page was opened on the 4th. */
const back = { today: '2026-11-04', now: '2026-11-05', awayMs: minutes(8 * 60), typing: false }

describe('back in front after midnight', () => {
  test('away an hour or longer: the new day', () => {
    expect(onReturn(back)).toEqual({ today: '2026-11-05' })
    expect(onReturn({ ...back, awayMs: minutes(60) })).toEqual({ today: '2026-11-05' })
  })

  test('away less than an hour: the page stays on its day, which is yesterday now', () => {
    expect(onReturn({ ...back, awayMs: minutes(59) })).toEqual({ today: '2026-11-05', date: '2026-11-04' })
  })

  test('with something typed and not sent yet it stays however long it took', () => {
    expect(onReturn({ ...back, typing: true })).toEqual({ today: '2026-11-05', date: '2026-11-04' })
  })

  test('a day chosen before stays', () => {
    expect(onReturn({ ...back, date: '2026-11-01' })).toEqual({ today: '2026-11-05', date: '2026-11-01' })
    expect(onReturn({ ...back, date: '2026-11-05' })).toEqual({ today: '2026-11-05' }) // (tomorrow, looked at yesterday)
  })
})

test('back in front on the same day changes nothing', () => {
  expect(onReturn({ ...back, now: '2026-11-04' })).toEqual({ today: '2026-11-04' })
  expect(onReturn({ ...back, now: '2026-11-04', date: '2026-11-01' })).toEqual({ today: '2026-11-04', date: '2026-11-01' })
})
