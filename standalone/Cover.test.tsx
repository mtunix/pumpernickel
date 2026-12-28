import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Cover } from './Cover.tsx'
import type { TabState } from './tabs.ts'

/** The cover, and what it does with the next state. */
function cover(state: TabState, first = false) {
  const listeners = new Set<() => void>()
  const [onAgain, onReload] = [vi.fn(), vi.fn()]
  const { container } = render(
    <Cover
      state={() => state}
      subscribe={(listener) => (listeners.add(listener), () => listeners.delete(listener))}
      first={first}
      onAgain={onAgain}
      onReload={onReload}
      rescue={() => Promise.reject(new Error('not asked for'))}
    />,
  )
  const become = (next: TabState) =>
    act(() => {
      state = next
      for (const listener of listeners) listener()
    })
  return { container, become, onAgain, onReload }
}
const error = new Error('why')

test.each([
  ['noStorage', /private windows/],
  ['held', /Close the other windows/],
  ['other', /Nothing was deleted/],
] as const)('says why the app cannot start: %s', async (problem, text) => {
  const { onAgain } = cover({ at: 'cannotStart', problem, error })
  expect(screen.getByRole('region', { name: "Pumpernickel can't start" })).toHaveTextContent(text)
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(onAgain).toHaveBeenCalled()
})

test('an app that did not arrive whole says so, and nothing of lost data', () => {
  cover({ at: 'cannotStart', problem: 'notLoaded', error })
  expect(screen.getByRole('region', { name: "Pumpernickel can't start" })).toHaveTextContent(/Check your internet connection/)
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Try again'])
})

test.each<TabState>([{ at: 'outdated' }, { at: 'cannotStart', problem: 'newer', error }])(
  'a page older than the data is to be loaded anew: %o',
  async (state) => {
    const { onReload } = cover(state)
    expect(screen.getByRole('region', { name: 'Pumpernickel was updated' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(onReload).toHaveBeenCalled()
  },
)

test('the start is said, the first one as such, and a later one, the database coming from another tab, is not', () => {
  const { container, become } = cover({ at: 'starting' }, true)
  expect(screen.getByRole('status')).toHaveTextContent('The first time takes a few seconds')
  become({ at: 'ready' })
  expect(container).toBeEmptyDOMElement()
  become({ at: 'starting', step: 'opening' })
  expect(container).toBeEmptyDOMElement()
})

test('a later start is said without the words of the first', () => {
  cover({ at: 'starting' })
  expect(screen.getByRole('status')).toHaveTextContent('Opening your data…')
})

test('another tab that has the data and is asleep is named until it answers', () => {
  const { container, become } = cover({ at: 'ready' })
  become({ at: 'silent' })
  expect(screen.getByRole('region', { name: 'Another tab has your data' })).toBeVisible()
  become({ at: 'ready' })
  expect(container).toBeEmptyDOMElement()
})
