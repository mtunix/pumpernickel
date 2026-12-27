import { settingMarks } from './session-chart.ts'

const session = (date: string, setting: number | null) => ({ date, setsDone: 2, details: [], rpe: null, bodyKg: null, setting })
const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' as const }

test('marks where the setting changed and notes each session at it', () => {
  const sessions = [session('2026-11-17', null), session('2026-11-24', 60), session('2026-12-01', 60), session('2026-12-08', 55)]
  expect(settingMarks(sessions, feet)).toEqual({
    markers: [
      { date: '2026-11-24', label: '60 cm' },
      { date: '2026-12-08', label: '55 cm' },
    ],
    notes: { '2026-11-24': '60 cm', '2026-12-01': '60 cm', '2026-12-08': '55 cm' },
  })
  expect(settingMarks([session('2026-11-24', 60), session('2026-12-08', 60)], feet).markers).toEqual([]) // the first is no change
  expect(settingMarks(sessions, null)).toEqual({ markers: [], notes: {} })
})
