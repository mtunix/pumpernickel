import { act, renderHook } from '@testing-library/react'
import { forgetKept } from '../common/person.ts'
import { chooseDate, discardDraft, saveDraft, settingsRead, typeField, useProfileDraft, withDraft } from './profile-draft.ts'
import type { Form } from './profile-form.ts'

const stored = { pal: '1.4', goalWeightKg: '80' } as Form
const today = '2026-11-17'

/** The page over `stored` (or a version read since), with the date it applies from when it isn't today. */
function open() {
  const { result } = renderHook(useProfileDraft)
  const shown = (settings = stored) => {
    const { form, changed } = withDraft(result.current, settings, 'metric')
    return { pal: form.pal, goal: form.goalWeightKg, changed, date: result.current.chosenDate }
  }
  /** Sends what shows; answer(false): refused. */
  function save() {
    let answer = (_saved: boolean) => {}
    act(() => void saveDraft(withDraft(result.current, stored, 'metric').form, 'metric', new Promise((resolve) => (answer = resolve))))
    return (saved = true) => act(async () => answer(saved))
  }
  return { shown, save }
}
const type = (key: keyof Form, value: string) => act(() => typeField(key, value, stored, 'metric'))
const read = () => act(settingsRead)

test('typed back to what is saved is no change, and follows a version saved elsewhere', () => {
  const { shown } = open()
  type('pal', '1.6')
  expect(shown()).toEqual({ pal: '1.6', goal: '80', changed: true, date: undefined })
  type('pal', '1.4')
  expect(shown({ ...stored, pal: '1.5' })).toEqual({ pal: '1.5', goal: '80', changed: false, date: undefined })
})

test('what is saved shows until the settings are read again, and is no change', async () => {
  const { shown, save } = open()
  type('pal', '1.6')
  await save()()
  expect(shown()).toMatchObject({ pal: '1.6', changed: false })
  read()
  expect(shown({ ...stored, pal: '1.6', goalWeightKg: '75' })).toEqual({ pal: '1.6', goal: '75', changed: false, date: undefined })
})

test('typed while a save is on its way, also back to the value before it: unsaved, for the date chosen', async () => {
  const { shown, save } = open()
  type('pal', '1.6')
  act(() => chooseDate('2026-11-20', today))
  const answer = save()
  type('pal', '1.4')
  await answer()
  expect(shown()).toEqual({ pal: '1.4', goal: '80', changed: true, date: '2026-11-20' })
  read()
  expect(shown({ ...stored, pal: '1.6' })).toEqual({ pal: '1.4', goal: '80', changed: true, date: '2026-11-20' })
})

test('refused, what was sent is still unsaved', async () => {
  const { shown, save } = open()
  type('pal', '1.6')
  act(() => chooseDate('2026-11-20', today))
  await save()(false)
  read()
  expect(shown()).toEqual({ pal: '1.6', goal: '80', changed: true, date: '2026-11-20' })
})

test('discarded while a save is on its way: back to what is being saved', async () => {
  const { shown, save } = open()
  type('pal', '1.6')
  const answer = save()
  type('goalWeightKg', '75')
  act(discardDraft)
  expect(shown()).toMatchObject({ pal: '1.6', goal: '80' })
  await answer()
  expect(shown()).toMatchObject({ pal: '1.6', goal: '80', changed: false })
  act(discardDraft)
  expect(shown()).toMatchObject({ pal: '1.6', changed: false })
})

test('today picked as the date is no chosen date: tomorrow it is not yesterday', () => {
  const { shown } = open()
  act(() => chooseDate('2026-11-20', today))
  act(() => chooseDate(today, today))
  expect(shown().date).toBeUndefined()
})

test("a save answered once someone else is at the app leaves that person's draft alone", async () => {
  const { shown, save } = open()
  type('pal', '1.6')
  const answer = save()
  forgetKept()
  type('goalWeightKg', '60')
  await answer()
  expect(shown()).toEqual({ pal: '1.4', goal: '60', changed: true, date: undefined })
})
