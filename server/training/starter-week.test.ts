// A starter plan on the days somebody picks.
import { describe, expect, test } from 'vitest'
import { withLocale } from '../settings/request-locale.ts'
import { localStarter } from '../../shared/training/starter/localized.ts'
import { starterTemplates } from '../../shared/training/starter/templates.ts'
import { arranged, isWeekFor, weekOf } from '../../shared/training/starter/week.ts'

const template = (id: string) => starterTemplates.find((t) => t.id === id)!
const week = (days: { weekday: number; name: string }[]) => days.map(({ weekday, name }) => `${weekday} ${name}`)

describe('the week a plan starts with', () => {
  test('its training days, and apart from them the days it climbs and how long', () => {
    expect(weekOf(template('full-body'))).toEqual({ days: [1, 3, 5] })
    expect(weekOf(template('climber'))).toEqual({ days: [3, 6], climbing: { days: [1, 5], minutes: 120 } })
    expect(weekOf(template('climber-6-day'))).toEqual({ days: [1, 2, 3, 4, 5, 7], climbing: { days: [2, 4, 7], minutes: 120 } })
    expect(weekOf(template('own'))).toEqual({ days: [] })
  })

  test.each(starterTemplates)('$name laid out on it is the plan as it is written', (plan) => {
    expect(arranged(plan, weekOf(plan))).toEqual(plan.days)
  })
})

describe('a plan on other days', () => {
  test('the workouts go in their order on the days picked, in whatever order they were tapped', () => {
    expect(week(arranged(template('full-body'), { days: [7, 2, 4] }))).toEqual(['2 Full body A', '4 Full body B', '7 Full body C'])
  })

  test('climbing comes last on a training day, and on another day alone', () => {
    const days = arranged(template('climber'), { days: [2, 4], climbing: { days: [6, 4], minutes: 90 } })
    expect(week(days)).toEqual(['2 Fingers & push', '4 Legs, push & core', '6 Bouldering'])
    expect(days[1].entries.at(-1)).toMatchObject({ exercise: 'Bouldering', reps: '90 min', minutes: 90 })
    expect(days[1].entries).toHaveLength(template('climber').days[3].entries.length + 1)
    expect(days[2].entries).toHaveLength(1)
  })

  test('while days are missing, the workouts there is a day for', () => {
    expect(week(arranged(template('full-body'), { days: [3] }))).toEqual(['3 Full body A'])
  })

  test('in German a day of only climbing has its German name', () => {
    const climber = withLocale('de-DE', localStarter).templates.find(({ id }) => id === 'climber')!
    expect(arranged(climber, { days: [1, 2], climbing: { days: [3], minutes: 120 } })[2].name).toBe('Bouldern')
  })
})

describe('whether a week suits a plan', () => {
  const climbing = { days: [2], minutes: 120 }
  test.each([
    ['as many days as workouts', 'full-body', { days: [1, 2, 3] }, true],
    ['too few', 'full-body', { days: [1, 2] }, false],
    ['too many', 'full-body', { days: [1, 2, 3, 4] }, false],
    ['a day twice', 'full-body', { days: [1, 1, 3] }, false],
    ['no weekday', 'full-body', { days: [0, 1, 3] }, false],
    ['no list', 'full-body', { days: '135' }, false],
    ['nothing', 'full-body', null, false],
    ['climbing in a plan without it', 'full-body', { days: [1, 2, 3], climbing }, false],
    ['a climber who climbs', 'climber', { days: [1, 2], climbing }, true],
    ['every day', 'climber', { days: [1, 2], climbing: { days: [1, 2, 3, 4, 5, 6, 7], minutes: 60 } }, true],
    ['a climber who never climbs', 'climber', { days: [1, 2], climbing: { days: [], minutes: 120 } }, false],
    ['a climber’s climbing left out', 'climber', { days: [1, 2] }, false],
    ['no minutes', 'climber', { days: [1, 2], climbing: { days: [2], minutes: 0 } }, false],
    ['more than a day', 'climber', { days: [1, 2], climbing: { days: [2], minutes: 1441 } }, false],
  ])('%s', (_, id, given, suits) => {
    expect(isWeekFor(template(id), given)).toBe(suits)
  })
})
