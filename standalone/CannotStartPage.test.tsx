import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CannotStartPage } from './CannotStartPage.tsx'

test.each([
  ['noStorage', /private windows/],
  ['held', /open in another tab/],
  ['other', /Nothing was deleted/],
] as const)('says why the app cannot start: %s', async (problem, text) => {
  const again = vi.fn()
  render(<CannotStartPage problem={problem} onAgain={again} />)
  expect(screen.getByRole('region', { name: "Pumpernickel can't start" })).toHaveTextContent(text)
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(again).toHaveBeenCalled()
})
