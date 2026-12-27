import { act, renderHook } from '@testing-library/react'
import { useOpened } from './opened.ts'

test('closes what was open when it was asked to, not what was opened since, also not the same thing opened again', () => {
  const { result } = renderHook(() => useOpened<string>())
  const [, open] = result.current
  const shown = () => result.current[0]
  const close = () => result.current[2]
  act(() => open('Oats'))
  const answered = close()
  act(() => close()())
  expect(shown()).toBeUndefined()

  act(() => open('Pizza'))
  act(() => answered())
  expect(shown()).toBe('Pizza')
  act(() => close()())
  act(() => open('Oats'))
  act(() => answered())
  expect(shown()).toBe('Oats')
})
