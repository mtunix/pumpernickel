import { beats, bestOf, newRecord, type Ranking } from '../../shared/training/rules.ts'
import { parseSetting, recordGain, settingText } from './sets.ts'

const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' as const }
const level = { name: 'Level', unit: '', harder: 'more' as const }
const less: Ranking = { harder: 'less', order: 'strongest first', bands: [] }
const more: Ranking = { ...less, harder: 'more' }
const set = (reps: number, setting: number | null, setNumber = 1) => ({ setNumber, reps, weightKg: null, easierReps: null, timedReps: null, setting })

test('a setting value in short: with its unit, else with its name', () => {
  expect(settingText(55, feet)).toBe('55 cm')
  expect(settingText(52.5, feet)).toBe('52.5 cm')
  expect(settingText(3, level)).toBe('Level 3')
  expect(settingText(null, feet)).toBe('')
  expect(settingText(55, null)).toBe('')
})

test('reads a typed value with a point or comma', () => {
  expect(parseSetting(' 55 ')).toBe(55)
  expect(parseSetting('52,5')).toBe(52.5)
  expect(parseSetting('')).toBeNull()
  expect(parseSetting('close')).toBeUndefined()
  expect(parseSetting('52,')).toBeUndefined()
})

test('records: the harder setting wins before reps; none noted is the easiest; without a direction it is ignored', () => {
  expect(beats(set(11, 55), set(13, 60), less)).toBe(true)
  expect(beats(set(13, 60), set(11, 55), less)).toBe(false)
  expect(beats(set(13, 55), set(11, 55), less)).toBe(true) // the same setting: more reps
  expect(beats(set(11, 60), set(13, null), less)).toBe(true)
  expect(beats(set(11, 60), set(13, 55), more)).toBe(true)
  expect(beats(set(11, 55), set(13, 60))).toBe(false)
  expect(beats(set(11, 60), set(13, 55))).toBe(false)
  expect(bestOf([set(13, 60), set(11, 55), set(10, 55)], less)).toEqual(set(11, 55))
  // today's sets at a harder setting beat the old record with fewer reps
  expect(newRecord([set(15, 55), set(11, 55, 2)], set(13, 60), less)).toEqual(set(15, 55))
})

test('what a record gained: the setting when it changed, else the usual', () => {
  expect(recordGain(set(11, 55), set(13, 60), 'reps', feet)).toBe('60 → 55 cm')
  expect(recordGain(set(11, 55), set(13, null), 'reps', feet)).toBe('55 cm')
  expect(recordGain(set(14, 55), set(11, 55), 'reps', feet)).toBe('+3 reps')
  expect(recordGain(set(14, 55), set(11, 60), 'reps')).toBe('+3 reps') // no setting on the exercise
})
